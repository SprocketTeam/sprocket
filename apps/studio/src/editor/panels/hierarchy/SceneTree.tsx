import {
  RiAddLine,
  RiClipboardLine,
  RiDeleteBinLine,
  RiFileCopy2Line,
  RiFileCopyLine,
  RiScissorsCutLine,
} from "@remixicon/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@sprocket/ui/lib/utils";
import { plural } from "@sprocket/lang";
import { Button } from "@sprocket/ui/chrome/button";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuTrigger,
} from "@sprocket/ui/chrome/context-menu";
import { RowList, RowListItem, type RowListHandle } from "@sprocket/ui/chrome/row-list";
import { isTyping, pickedForMenu, type PickMove } from "@sprocket/ui/lib/row-list";
import { takesAssets } from "../../../project/assetDrop.ts";
import { findNode, findParent, nodeSpec, type SceneNode } from "../../../project/model.ts";
import { droppedAssetId, droppedAssetIds, hasAssetDrag } from "../../../project/assets.ts";
import { NODE_DRAG_TYPE } from "../../../project/backpackNodes.ts";
import { openNode, opensOnDoubleClick } from "../preview.ts";
import { frameNode } from "../../scene/frame.ts";
import { getSetting } from "../../../settings.ts";
import { projectSceneWord } from "../../../project/appProject.ts";
import { editState } from "../../../project/editState.ts";
import { askedIn, clonesIn, madeIn, runningPrefix } from "../../../project/runningIn.ts";
import { spawnedNow } from "../../../project/spawned.ts";
import { isAskedId } from "../../../project/question.ts";
import { enterGroup } from "../../scene/groupEdit.ts";
import { editedScene, store, useStudio } from "../../../project/store.ts";
import { shortcut } from "../../shell/commands.ts";
import { createNodeRequest } from "../../scene/createNodeDialog.ts";
import { openScript } from "../../shell/dock/dock.ts";
import { setSetting, useSetting } from "../../../settings.ts";
import { carryProps } from "../../../ui/carryProps.ts";
import { rowKey } from "../../../ui/rowKeys.ts";
import { CreateRoot, MakeProject } from "./SceneEmptyStates.tsx";
import { PrefabBack } from "./PrefabBack.tsx";
import { SubsceneSwitcher } from "./SubsceneSwitcher.tsx";
import { guidesOf } from "./guides.ts";
import { NodeMenu } from "./NodeMenu.tsx";
import { SelectionBar, SelectionButton } from "./SelectionBar.tsx";
import { ViewMenu } from "./ViewMenu.tsx";
import { isPlaceDrag, placeDropped } from "./sceneDrag.ts";
import { useHoldToOpen } from "./holdToOpen.ts";
import { rowAt } from "./reveal.ts";
import { MadeRowContent, NodeRowContent, StandInRow } from "./SceneTreeRows.tsx";
import { hiddenClones, sameMade, TREE_ROW, treeRows } from "./treeRows.ts";
import { pickedNode } from "../../scene/pickNode.ts";
import {
  applySelection,
  currentSelection,
  NO_SELECTION,
  nodeSelection,
} from "../../scene/nodeSelection.ts";

const ROW_HEIGHT = 24;
const NOTHING: ReadonlySet<string> = new Set();

type DropZone = "before" | "inside" | "after";

export function SceneTree() {
  const hasScenes = useStudio((s) => !!editedScene(s));
  const sceneLabel = useStudio((s) => projectSceneWord(s.project, { capital: true }));
  const root = useStudio((s) => editedScene(s)?.root ?? null);
  const clones = useStudio((state) => {
    const s = editState(state);
    return clonesIn(s, runningPrefix(s, editedScene(s)));
  });
  const made = useStudio((state) => {
    const s = editState(state);
    return madeIn(s, editedScene(s));
  }, sameMade);
  // Listed without Live Changes too: it's waiting for an answer.
  const asked = useStudio((s) => askedIn(s, editedScene(s)));
  const selectedId = useStudio((s) => s.selectedId);
  const [collapsed, setCollapsed] = useState(NOTHING);
  // What a running project made starts out closed.
  const [openMade, setOpenMade] = useState(NOTHING);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [lifted, setLifted] = useState(NOTHING);
  const [assetOver, setAssetOver] = useState<string | null>(null);
  const [drop, setDrop] = useState<{ id: string; zone: DropZone } | null>(null);
  const sel = nodeSelection.useValue();
  const list = useRef<RowListHandle>(null);
  const showClones = useSetting("explorer.showClones");
  const lines = useSetting("explorer.lines");
  const rows = useMemo(
    () => (root ? treeRows(root, clones, made, collapsed, openMade, showClones, asked) : []),
    [root, clones, made, collapsed, openMade, showClones, asked],
  );
  const hidden = showClones ? null : hiddenClones(clones, made);
  const byKey = useMemo(() => new Map(rows.map((r) => [r.key, r])), [rows]);
  useEffect(() => {
    if (renaming) list.current?.reveal(renaming);
  }, [renaming]);
  // Opens the rows a node picked in the Game view is under.
  useEffect(() => {
    const stopListening = pickedNode.subscribe(() => {
      const id = pickedNode.get()?.id;
      const tree = editedScene(store.state)?.root ?? null;
      const above: string[] = [];
      for (let up = id && findParent(tree, id); up; up = findParent(tree, up.id)) above.push(up.id);
      setCollapsed((old) =>
        above.some((a) => old.has(a)) ? new Set([...old].filter((c) => !above.includes(c))) : old,
      );
    });
    return () => void stopListening();
  }, []);
  const hold = useHoldToOpen((id) =>
    setCollapsed((old) => new Set([...old].filter((c) => c !== id))),
  );
  if (!hasScenes) return <MakeProject />;
  if (!root) return <CreateRoot />;

  const current = currentSelection(sel, selectedId);
  const picked = rows.flatMap((r) => (r.kind === "node" && current.ids.has(r.key) ? [r.key] : []));
  const value = byKey.get(selectedId)?.kind === "made" ? [selectedId] : picked;
  const guides = guidesOf(rows, value, lines);
  const idsFor = (id: string) => (picked.includes(id) ? picked : [id]);
  const nodeAt = (key: string | null) => {
    const row = byKey.get(key ?? "");
    return row?.kind === "node" ? row.node : undefined;
  };

  const focusEl = (id: string) => requestAnimationFrame(() => list.current?.focus(id));

  const focusRow = (id: string) => {
    applySelection({ ids: new Set([id]), lead: id });
    focusEl(id);
  };

  const toggle = (id: string, open?: boolean) => {
    const flip = (prev: ReadonlySet<string>, on: boolean) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    };
    if (byKey.get(id)?.kind === "made") setOpenMade((prev) => flip(prev, open ?? !prev.has(id)));
    else setCollapsed((prev) => flip(prev, !(open ?? prev.has(id))));
  };

  // After a delete or a cut, the store picks what's selected next.
  const focusNext = () => {
    const next = store.state.selectedId;
    if (next) focusRow(next);
    else applySelection(NO_SELECTION);
  };

  const remove = (ids: string[]) => {
    if (ids.length > 1) store.deleteNodes(ids);
    else if (ids[0]) store.deleteNode(ids[0]);
    focusNext();
  };

  const pickCopies = (copies: string[]) => {
    const lead = copies.at(-1);
    if (!lead) return;
    applySelection({ ids: new Set(copies), lead });
    focusEl(lead);
  };

  const duplicate = (ids: string[]) =>
    pickCopies(
      ids.length > 1
        ? store.duplicateNodes(ids)
        : [store.duplicateNode(ids[0]!)].filter((c): c is string => !!c),
    );

  const cut = (ids: string[]) => {
    store.cutNodes(ids);
    focusNext();
  };

  const paste = (targetId?: string) => pickCopies(store.pasteNodes(targetId));

  // Double-click renames, so this is how a node opens from the keyboard.
  const open = (node: SceneNode) => {
    if (node.instance || (node.type === "Animation" && !node.scripts?.length))
      openNode(store.state.project, node);
    else openScript(node.id);
  };

  const onKeyDown = (e: KeyboardEvent, id: string) => {
    const at = nodeAt(id);
    if (!at) return;
    const act = rowKey(e);
    if (act) {
      e.preventDefault();
      if (idsFor(id).length > 1) return;
      if (act === "rename") setRenaming(id);
      else open(at);
      return;
    }
    const mod = e.metaKey || e.ctrlKey;
    const many = idsFor(id).length > 1;
    const letter = e.key.toLowerCase();
    if (mod && letter === "d") {
      duplicate(idsFor(id));
    } else if (mod && !e.altKey && !e.shiftKey && letter === "x") {
      cut(idsFor(id));
    } else if (mod && !e.altKey && !e.shiftKey && letter === "c") {
      store.copyNodes(idsFor(id));
    } else if (mod && !e.altKey && !e.shiftKey && letter === "v") {
      paste(id);
    } else if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      if (many) return;
      store.moveNode(id, e.key === "ArrowUp" ? -1 : 1);
      focusRow(id);
    } else
      switch (e.key) {
        case "Escape":
          if (!many) return;
          focusRow(id);
          break;
        case "f":
        case "F":
          if (mod || e.altKey || many) return;
          frameNode(id);
          break;
        case "Delete":
        case "Backspace":
          remove(idsFor(id));
          break;
        default:
          return;
      }
    e.preventDefault();
  };

  const zoneAt = (e: React.DragEvent, node: SceneNode): DropZone | null => {
    if (!dragging || dragging === node.id) return null;
    const moving = findNode(root, dragging);
    if (!moving || findNode(moving, node.id)) return null;
    const box = e.currentTarget.getBoundingClientRect();
    const at = (e.clientY - box.top) / box.height;
    const canHold = nodeSpec(node.type).canHaveChildren && !node.instance;
    if (node.id === root.id) return canHold ? "inside" : null;
    if (canHold && at > 0.25 && at < 0.75) return "inside";
    return at < 0.5 ? "before" : "after";
  };

  const holds = (a: string, b: string) => {
    const at = findNode(root, a);
    return !!at && !!findNode(at, b);
  };

  /** Moves nodes into a parent, before one of its children or to the end. */
  const moveNodes = (group: string[], parentId: string, before?: string) => {
    const moving = group.filter(
      (id) =>
        id !== root.id && !holds(id, parentId) && !group.some((o) => o !== id && holds(o, id)),
    );
    const was = store.state.project;
    store.together(() => {
      for (const id of moving) store.reparentNode(id, parentId, before);
    });
    return store.state.project !== was;
  };

  const onDrop = (target: SceneNode, zone: DropZone) => {
    if (!dragging) return;
    const group = idsFor(dragging);
    if (group.some((id) => id !== root.id && holds(id, target.id))) return;
    if (zone === "inside") {
      toggle(target.id, true);
      moveNodes(group, target.id);
      return;
    }
    const parent = findParent(root, target.id);
    if (!parent) return;
    const siblings = parent.children.filter((c) => !group.includes(c.id));
    const at = siblings.findIndex((c) => c.id === target.id);
    moveNodes(group, parent.id, zone === "before" ? target.id : siblings[at + 1]?.id);
  };

  // Space picks a row up, and the arrows move it. Clones and spawned nodes only show beside it.
  const reorder = (id: string, { parent, rows: placed }: PickMove) => {
    const into = nodeAt(parent);
    if (!into || into.instance || !nodeSpec(into.type).canHaveChildren) return false;
    const group = idsFor(id);
    const at = placed.findIndex((r) => r.key === id);
    const { depth } = placed[at]!;
    let before: string | undefined;
    for (let i = at + 1; i < placed.length && placed[i]!.depth >= depth; i++) {
      const { key, depth: own } = placed[i]!;
      if (own !== depth || group.includes(key) || !nodeAt(key)) continue;
      before = key;
      break;
    }
    const moved = moveNodes(group, into.id, before);
    if (moved) toggle(into.id, true);
    return moved;
  };

  const clip = (e: React.ClipboardEvent, act: (id: string) => void) => {
    const id = nodeAt(rowAt(e.target))?.id;
    if (!id || isTyping(e.target)) return;
    e.preventDefault();
    act(id);
  };

  const menuNode = nodeAt(menuFor);

  return (
    <div className="flex size-full flex-col">
      <PrefabBack />
      <SubsceneSwitcher />
      <SelectionBar count={picked.length} onClear={() => focusRow(selectedId)}>
        <SelectionButton label="Cut" icon={<RiScissorsCutLine />} onClick={() => cut(picked)} />
        <SelectionButton
          label="Copy"
          icon={<RiFileCopyLine />}
          onClick={() => store.copyNodes(picked)}
        />
        <SelectionButton
          label="Duplicate"
          icon={<RiFileCopy2Line />}
          onClick={() => duplicate(picked)}
        />
        <SelectionButton label="Delete" icon={<RiDeleteBinLine />} onClick={() => remove(picked)} />
      </SelectionBar>
      <ContextMenu
        onTarget={(target) => {
          const id = nodeAt(rowAt(target))?.id ?? null;
          setMenuFor(id);
          if (id) applySelection({ ids: new Set(pickedForMenu(picked, id)), lead: id });
        }}
      >
        <ContextMenuTrigger
          render={
            <RowList
              handle={list}
              role="tree"
              aria-label={sceneLabel}
              aria-multiselectable
              mode="multiple"
              rows={rows}
              rowHeight={ROW_HEIGHT}
              value={value}
              active={selectedId || null}
              onValueChange={(next, { key }) => {
                const nodes = next.length > 1 ? next.filter((id) => nodeAt(id)) : next;
                applySelection({ ids: new Set(nodes), lead: key });
              }}
              onOpenChange={(ids, open) => ids.forEach((id) => toggle(id, open))}
              onItemKeyDown={onKeyDown}
              canReorder={(id) => id !== root.id && !!nodeAt(id)}
              onReorder={reorder}
              className="scroll-fade min-h-0 flex-1 overflow-auto"
              onCut={(e) => clip(e, (id) => cut(idsFor(id)))}
              onCopy={(e) => clip(e, (id) => store.copyNodes(idsFor(id)))}
              onPaste={(e) => clip(e, paste)}
            >
              {({ key, depth, place }) => {
                const row = byKey.get(key)!;
                const { style, ...aria } = place;
                const indent = { ...style, paddingLeft: 4 + depth * 14 };
                const { node, open } = row;
                if (row.kind === "clone" || row.kind === "inner")
                  return (
                    <StandInRow
                      row={row}
                      guides={guides.get(key)}
                      onToggle={toggle}
                      style={indent}
                      {...aria}
                    />
                  );
                if (row.kind === "made")
                  return (
                    <RowListItem
                      value={key}
                      data-spawned={key}
                      role="treeitem"
                      {...aria}
                      aria-selected={key === selectedId}
                      aria-expanded={open}
                      onDoubleClick={() => {
                        if (isAskedId(node.id)) enterGroup(node.id);
                        else
                          openNode(store.state.project, spawnedNow(store.state, node.id) ?? node);
                      }}
                      style={indent}
                      className={cn(
                        TREE_ROW,
                        "text-muted-fg",
                        key === selectedId ? "bg-active-row text-fg" : "hover:bg-accent/60",
                      )}
                    >
                      <MadeRowContent row={row} guides={guides.get(key)} onToggle={toggle} />
                    </RowListItem>
                  );
                const selected = picked.includes(node.id);
                const zone = drop?.id === node.id ? drop.zone : null;
                return (
                  <RowListItem
                    value={node.id}
                    data-id={node.id}
                    role="treeitem"
                    {...aria}
                    aria-selected={selected}
                    aria-expanded={open}
                    {...carryProps({
                      disabled: renaming === node.id,
                      count: idsFor(node.id).length,
                      fill: (data) => {
                        data.effectAllowed = "copyMove";
                        data.setData("text/plain", node.name);
                        data.setData(NODE_DRAG_TYPE, node.id);
                      },
                      onStart: () => {
                        setDragging(node.id);
                        setLifted(new Set(idsFor(node.id)));
                      },
                      onEnd: () => {
                        setDragging(null);
                        setLifted(NOTHING);
                        setDrop(null);
                      },
                    })}
                    onDragOver={(e) => {
                      hold(open === false ? node.id : null);
                      if (hasAssetDrag(e)) {
                        if (!takesAssets(node)) return;
                        e.preventDefault();
                        e.dataTransfer.dropEffect = "copy";
                        return setAssetOver(node.id);
                      }
                      if (isPlaceDrag(e)) {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = "copy";
                        return setAssetOver(node.id);
                      }
                      const next = zoneAt(e, node);
                      if (!next) return setDrop(null);
                      e.preventDefault();
                      e.dataTransfer.dropEffect = "move";
                      if (zone !== next) setDrop({ id: node.id, zone: next });
                    }}
                    onDragLeave={(e) => {
                      if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
                      setDrop((d) => (d?.id === node.id ? null : d));
                      setAssetOver((id) => (id === node.id ? null : id));
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      setAssetOver(null);
                      const assetId = droppedAssetId(e);
                      if (assetId) store.dropAsset(node.id, assetId, undefined, droppedAssetIds(e));
                      else if (isPlaceDrag(e)) placeDropped(e, node.id);
                      else if (zone) onDrop(node, zone);
                      setDrop(null);
                    }}
                    onDoubleClick={() => {
                      if (renaming === node.id) return;
                      const { project } = store.state;
                      if (
                        getSetting("explorer.doubleClick") === "open" &&
                        opensOnDoubleClick(project, node)
                      )
                        openNode(project, node);
                      else setRenaming(node.id);
                    }}
                    className={cn(
                      TREE_ROW,
                      "data-moving:ring-2 data-moving:ring-ring data-moving:ring-inset",
                      node.id === selectedId
                        ? "bg-active-row"
                        : selected
                          ? "bg-accent text-accent-fg"
                          : "hover:bg-accent/60",
                      lifted.has(node.id) && "opacity-50",
                      assetOver === node.id && "bg-primary/15 ring-1 ring-primary ring-inset",
                      zone === "inside" &&
                        "bg-info/15 outline-solid outline-1 -outline-offset-1 outline-info",
                      zone === "before" &&
                        "before:absolute before:inset-x-0 before:top-0 before:h-0.5 before:bg-info",
                      zone === "after" &&
                        "after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-info",
                    )}
                    style={indent}
                  >
                    <NodeRowContent
                      node={node}
                      guides={guides.get(key)}
                      open={open}
                      onToggle={toggle}
                      renaming={renaming === node.id}
                      onRenamed={(name) => {
                        if (name !== null) store.renameNode(node.id, name);
                        setRenaming(null);
                      }}
                    />
                  </RowListItem>
                );
              }}
            </RowList>
          }
        />
        {menuNode ? (
          <NodeMenu
            node={menuNode}
            isRoot={menuNode.id === root.id}
            ids={idsFor(menuNode.id)}
            siblings={findParent(root, menuNode.id)?.children}
            onRename={() => setRenaming(menuNode.id)}
            count={idsFor(menuNode.id).length}
            onDuplicate={() => duplicate(idsFor(menuNode.id))}
            onDelete={() => remove(idsFor(menuNode.id))}
            onCut={() => cut(idsFor(menuNode.id))}
            onCopy={() => store.copyNodes(idsFor(menuNode.id))}
            onPaste={() => paste(menuNode.id)}
          />
        ) : (
          <ContextMenuContent className="min-w-52">
            <ContextMenuItem onClick={() => createNodeRequest.set({ kind: "add", parentId: null })}>
              <RiAddLine /> Add Node…
              <ContextMenuShortcut>{shortcut("Mod+Alt+A")}</ContextMenuShortcut>
            </ContextMenuItem>
            <ContextMenuItem
              disabledWhy={!store.canPasteNodes ? "Copy or cut a node first" : undefined}
              onClick={() => paste(root.id)}
            >
              <RiClipboardLine /> Paste
              <ContextMenuShortcut>{shortcut("Mod+V")}</ContextMenuShortcut>
            </ContextMenuItem>
            <ContextMenuSeparator />
            <ViewMenu
              shown={[
                ["explorer.showClones", "Clones and Spawned Nodes"],
                ["explorer.showLayers", "Layer Names"],
              ]}
            />
          </ContextMenuContent>
        )}
      </ContextMenu>
      {!!hidden?.total && (
        <p className="flex shrink-0 items-center gap-1.5 px-2 py-1 text-xs text-muted-fg">
          {[
            hidden.clones && plural(hidden.clones, "clone"),
            hidden.spawned && plural(hidden.spawned, "spawned node"),
          ]
            .filter(Boolean)
            .join(" and ")}{" "}
          hidden
          <Button
            size="xs"
            variant="link"
            className="h-auto p-0"
            onClick={() => setSetting("explorer.showClones", true)}
          >
            Show
          </Button>
        </p>
      )}
    </div>
  );
}
