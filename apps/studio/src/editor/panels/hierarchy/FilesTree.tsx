import {
  RiArrowRightSLine,
  RiDeleteBinLine,
  RiFileCopyLine,
  RiScissorsCutLine,
} from "@remixicon/react";
import { cn } from "@sprocket/ui/lib/utils";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@sprocket/ui/chrome/context-menu";
import { RowList, RowListItem, type RowListHandle } from "@sprocket/ui/chrome/row-list";
import { isTyping, pickedForMenu, type PickMove } from "@sprocket/ui/lib/row-list";
import { ASSET_DRAG_TYPE, ASSETS_DRAG_TYPE, assetRef } from "../../../project/assets.ts";
import { openImage, openPreview, openQuickLook } from "../preview.ts";
import { slicerImage } from "../slicer/slicerTarget.ts";
import {
  canDrop,
  findFolder,
  fileRows,
  ITEM_DRAG_TYPE,
  type Drop,
  type FileRow,
} from "../../../project/folders.ts";
import {
  findFile,
  findStyle,
  isPrefab,
  mainFile,
  prefabsFolder,
  sceneKind,
} from "../../../project/model.ts";
import { shownSceneId, store, useStudio } from "../../../project/store.ts";
import { useSetting } from "../../../settings.ts";
import { openScript, openSpriteEditor } from "../../shell/dock/dock.ts";
import { SceneIcon } from "../../scene/NodeIcon.tsx";
import { PrefabMark } from "../../scene/PrefabBar.tsx";
import { makePrefab, openScene } from "../../scene/prefabMode.ts";
import { NODE_DRAG_TYPE } from "../../../project/backpackNodes.ts";
import { NewMenu } from "../../scene/SceneMenu.tsx";
import { deleteFiles } from "../../shell/deleteFiles.ts";
import { FileRenameBox } from "./FileRenameBox.tsx";
import { FileRowIcon } from "./FileRowIcon.tsx";
import { FileRowMenu } from "./FileRowMenu.tsx";
import { guidesOf } from "./guides.ts";
import { ClipboardItems, FilesViewMenu, NewItems, ProjectSettingsItem } from "./FilesMenuParts.tsx";
import { SelectionBar, SelectionButton } from "./SelectionBar.tsx";
import {
  ROW,
  isAssetRow,
  isHidden,
  isItem,
  isSceneRow,
  nameOf,
  opens,
  renameNew,
  renameRequest,
} from "./filesModel.ts";
import { useHoldToOpen } from "./holdToOpen.ts";
import { rowAt } from "./reveal.ts";
import { IndentGuides } from "./TreeMarks.tsx";
import { carryProps } from "../../../ui/carryProps.ts";
import { PointerHint } from "../../../ui/Hint.tsx";
import { rowKey } from "../../../ui/rowKeys.ts";

export function FilesActions() {
  return (
    <NewMenu
      onScript={(kind) => renameNew(store.addFile(undefined, kind))}
      onStyle={() => {
        const id = store.addStyle();
        store.inspectStyle(id);
        renameNew(id);
      }}
      onFolder={() => renameNew(store.addFolder())}
      onSceneAdded={renameNew}
    />
  );
}

/** The project as files, like VS Code's Explorer: folders, scenes, script files, images and sounds. */
export function FilesTree() {
  const project = useStudio((s) => s.project);
  const sceneId = useStudio(shownSceneId);
  const prefabsId = prefabsFolder(project)?.id;
  const activeScript = useStudio((s) => s.activeScript);
  const liveScene = useStudio((s) => (s.running ? s.playingScene : null));
  const inspecting = useStudio((s) => s.inspecting);
  const inspectedStyle = useStudio((s) => s.inspectedStyle);
  const showHidden = useSetting("files.showHidden");
  const lines = useSetting("explorer.lines");
  const [open, setOpen] = useState(new Set<string>());
  const [renaming, setRenaming] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [dropInto, setDropInto] = useState<string | null | undefined>(undefined);
  const dragging = useRef<{ id: string; name: string }[] | null>(null);
  const [lifted, setLifted] = useState<string[]>([]);
  const list = useRef<RowListHandle>(null);
  const request = renameRequest.useValue();
  const rows = useMemo(() => fileRows(project, open, showHidden), [project, open, showHidden]);
  const byId = useMemo(() => new Map(rows.map((r) => [r.id, r])), [rows]);
  const pickRows = useMemo(
    () =>
      rows.map((r) => ({
        key: r.id,
        label: nameOf(r),
        depth: r.depth,
        open: opens(r) ? r.open : undefined,
        skip: r.kind === "sceneRoot",
      })),
    [rows],
  );
  const guides = guidesOf(pickRows, picked, lines);
  const main = mainFile(project)?.id;
  const chosen = rows.filter((r) => picked.includes(r.id));
  const chosenItems = chosen.filter(isItem);
  const rowsFor = (row: FileRow) => (picked.includes(row.id) ? chosen : [row]);
  const itemsFor = (row: FileRow) => rowsFor(row).filter((r) => isItem(r) && !isHidden(r));

  // A new row inside a closed folder opens it first, so the rename box shows.
  const [opened, setOpened] = useState<typeof request>(null);
  if (request && request !== opened) {
    setOpened(request);
    const folder = findFolder(project, request.id);
    const at = folder
      ? folder.parent
      : (
          project.scenes.find((s) => s.id === request.id) ??
          findFile(project, request.id) ??
          findStyle(project, request.id)
        )?.folder;
    setOpen((prev) => {
      const next = new Set(prev);
      for (let f = findFolder(project, at); f; f = findFolder(project, f.parent)) next.add(f.id);
      return next;
    });
    setRenaming(request.id);
  }
  useEffect(() => {
    if (request) renameRequest.set(null);
  }, [request]);

  useEffect(() => {
    if (renaming) list.current?.reveal(renaming);
  }, [renaming]);

  const toggle = (id: string, to?: boolean) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (to ?? !next.has(id)) next.add(id);
      else next.delete(id);
      return next;
    });

  // A click opens files and folders; scenes, which take you somewhere, open on double-click or Enter.
  const activate = (row: FileRow) => {
    if (isSceneRow(row)) openScene(row.id, true);
    else if (opens(row)) toggle(row.id);
    else if (row.kind === "file" || row.kind === "baseScript") openScript(row.id);
    else if (row.kind === "manifest") store.inspectProject();
    else if (row.kind === "style") store.inspectStyle(row.id);
    else if (row.kind === "image") openImage(row.id);
    else if (isAssetRow(row)) openPreview({ kind: "asset", id: row.id });
  };

  const removeRows = (list: FileRow[]) => deleteFiles(list.filter(isItem).map((r) => r.id));

  const focusEl = (id: string) => requestAnimationFrame(() => list.current?.focus(id));

  const cut = (list: FileRow[]) => store.cutFiles(list.map((r) => r.id));
  const copy = (list: FileRow[]) => store.copyFiles(list.map((r) => r.id));

  // Pastes into the folder, or the folder of the row it's pasted on.
  const paste = (row?: FileRow) => {
    const into = !row || isHidden(row) ? undefined : row.kind === "folder" ? row.id : row.parent;
    const ids = store.pasteFiles(into);
    const lead = ids.at(-1);
    if (!lead) return;
    if (findFolder(store.state.project, into)) toggle(into!, true);
    setPicked(ids);
    focusEl(lead);
  };

  const onKeyDown = (e: KeyboardEvent, id: string) => {
    const row = byId.get(id);
    if (!row) return;
    const many = rowsFor(row).length > 1;
    const letter = e.key.toLowerCase();
    if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && "xcv".includes(letter)) {
      if (letter === "x") cut(rowsFor(row));
      else if (letter === "c") copy(rowsFor(row));
      else paste(row);
      e.preventDefault();
      return;
    }
    const act = rowKey(e);
    if (act) {
      e.preventDefault();
      if (many) return;
      if (act === "rename" && !isHidden(row)) setRenaming(row.id);
      else if (e.key !== "F2") activate(row);
      return;
    }
    switch (e.key) {
      case " ":
        if (many || !openQuickLook(row.id)) return;
        break;
      case "Escape":
        if (!many) return;
        setPicked([row.id]);
        break;
      case "Delete":
      case "Backspace":
        removeRows(rowsFor(row));
        break;
      default:
        return;
    }
    e.preventDefault();
  };

  // The menu bar's Cut, Copy, and Paste.
  const clip = (e: React.ClipboardEvent, act: (row: FileRow) => void) => {
    const row = byId.get(rowAt(e.target) ?? "");
    if (!row || isTyping(e.target)) return;
    e.preventDefault();
    act(row);
  };

  // Names keep the rows in order, so a move only picks the folder or the scene.
  const moveInto = (id: string, { parent }: PickMove) => {
    const row = byId.get(id)!;
    const into = parent ?? undefined;
    if (into === row.parent) return false;
    const items = itemsFor(row);
    const fits = items.every((r) => canDrop(store.state.project, r.id, { folder: into }));
    if (!items.length || !fits) return false;
    if (into) toggle(into, true);
    store.together(() => {
      for (const r of items) store.moveToFolder(r.id, { folder: into }, nameOf(r));
    });
    return true;
  };

  // A row drops into the folder it's in, a folder row into itself, and empty space the top level.
  // A scene row takes files and assets into itself, and the rest beside it.
  const dropFor = (targets: (string | undefined)[]) => {
    const items = dragging.current;
    if (!items?.length) return null;
    const drops = targets.map((folder): Drop => ({ folder }));
    return (
      drops.find((drop) => items.every((i) => canDrop(store.state.project, i.id, drop))) ?? null
    );
  };

  const hold = useHoldToOpen((id) => toggle(id, true));

  const dropProps = (...targets: (string | undefined)[]) => ({
    onDragOver: (e: React.DragEvent) => {
      const drop = dropFor(targets);
      if (!drop) return;
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = "move";
      setDropInto(drop.folder ?? null);
    },
    onDrop: (e: React.DragEvent) => {
      const drop = dropFor(targets);
      const items = dragging.current;
      if (!drop || !items) return;
      e.preventDefault();
      e.stopPropagation();
      dragging.current = null;
      setDropInto(undefined);
      if (drop.folder !== undefined) toggle(drop.folder, true);
      // After the drag ends: unmounting the dragged row during the drop loses its dragend.
      setTimeout(() =>
        store.together(() => {
          for (const i of items) store.moveToFolder(i.id, drop, i.name);
        }),
      );
    },
  });

  // Dropping a node from the Scene tree on the Prefabs folder saves it as a prefab.
  const prefabDrop = (folder: string) => {
    const moves = dropProps(folder);
    return {
      onDragOver: (e: React.DragEvent) => {
        if (!e.dataTransfer.types.includes(NODE_DRAG_TYPE)) return moves.onDragOver(e);
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = "copy";
        setDropInto(folder);
      },
      onDrop: (e: React.DragEvent) => {
        const nodeId = e.dataTransfer.getData(NODE_DRAG_TYPE);
        if (!nodeId) return moves.onDrop(e);
        e.preventDefault();
        e.stopPropagation();
        setDropInto(undefined);
        toggle(folder, true);
        setTimeout(() => makePrefab(nodeId));
      },
    };
  };

  const menuRow = byId.get(menuFor ?? "");

  return (
    <div className="flex size-full flex-col">
      <SelectionBar
        count={chosen.length}
        onClear={() => {
          const last = picked.at(-1)!;
          setPicked([last]);
          focusEl(last);
        }}
      >
        <SelectionButton
          label="Cut"
          icon={<RiScissorsCutLine />}
          disabledWhy={!chosenItems.length ? "None of these can be cut" : undefined}
          onClick={() => cut(chosenItems)}
        />
        <SelectionButton
          label="Copy"
          icon={<RiFileCopyLine />}
          disabledWhy={!chosenItems.length ? "None of these can be copied" : undefined}
          onClick={() => copy(chosenItems)}
        />
        <SelectionButton
          label="Delete"
          icon={<RiDeleteBinLine />}
          disabledWhy={!chosenItems.length ? "None of these can be deleted" : undefined}
          onClick={() => removeRows(chosen)}
        />
      </SelectionBar>
      <ContextMenu
        onTarget={(target) => {
          const id = rowAt(target);
          setMenuFor(id);
          if (id) setPicked((now) => pickedForMenu(now, id));
        }}
      >
        <ContextMenuTrigger
          render={
            <RowList
              handle={list}
              role="tree"
              aria-label="Files"
              aria-multiselectable
              mode="multiple"
              rows={pickRows}
              rowHeight={24}
              value={picked}
              onValueChange={setPicked}
              onOpenChange={(ids, to) => ids.forEach((id) => toggle(id, to))}
              onItemKeyDown={onKeyDown}
              canReorder={(id) => !isHidden(byId.get(id)!)}
              onReorder={moveInto}
              className={cn(
                "scroll-fade min-h-0 flex-1 overflow-auto",
                dropInto === null && "bg-info/10",
              )}
              onCut={(e) => clip(e, (row) => cut(rowsFor(row)))}
              onCopy={(e) => clip(e, (row) => copy(rowsFor(row)))}
              onPaste={(e) => clip(e, paste)}
              {...dropProps(undefined)}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null))
                  setDropInto(undefined);
              }}
            >
              {({ key, depth, place }) => {
                const row = byId.get(key)!;
                const { style, ...aria } = place;
                const indent = { ...style, paddingLeft: `${0.25 + depth * 0.75}rem` };
                if (row.kind === "sceneRoot")
                  return (
                    <div role="presentation" style={indent} className={cn(ROW, "text-muted-fg")}>
                      <IndentGuides levels={guides.get(key)} step={12} pad={4} />
                      <RiArrowRightSLine className="invisible size-4 shrink-0" />
                      <SceneIcon type={sceneKind(row.scene)} />
                      <span className="truncate">{row.scene.name}</span>
                    </div>
                  );
                const current =
                  (isSceneRow(row) && row.id === sceneId) ||
                  ((row.kind === "file" || row.kind === "baseScript") && row.id === activeScript) ||
                  (row.kind === "manifest" && inspecting === "project") ||
                  (row.kind === "style" && inspecting === "style" && row.id === inspectedStyle);
                const hidden = isHidden(row);
                const selected = picked.includes(row.id);
                const into = row.kind === "folder" ? row.id : row.parent;
                return (
                  <RowListItem
                    value={row.id}
                    data-id={row.id}
                    role="treeitem"
                    {...aria}
                    aria-selected={selected}
                    data-current={current || undefined}
                    aria-expanded={opens(row) ? row.open : undefined}
                    {...carryProps({
                      disabled: hidden || renaming === row.id,
                      count: Math.max(1, itemsFor(row).length),
                      fill: (data) => {
                        const ids = itemsFor(row).map((r) => r.id);
                        data.effectAllowed = "copyMove";
                        data.setData(ITEM_DRAG_TYPE, row.id);
                        if (!isAssetRow(row)) return;
                        data.setData(ASSET_DRAG_TYPE, row.id);
                        data.setData(ASSETS_DRAG_TYPE, JSON.stringify(ids));
                        data.setData("text/plain", assetRef(row.id));
                      },
                      onStart: () => {
                        const items = itemsFor(row);
                        dragging.current = items.map((r) => ({ id: r.id, name: nameOf(r) }));
                        setLifted(items.map((r) => r.id));
                      },
                      onEnd: () => {
                        dragging.current = null;
                        setDropInto(undefined);
                        setLifted([]);
                      },
                    })}
                    onDragOverCapture={() => hold(opens(row) && !row.open ? row.id : null)}
                    {...(!hidden &&
                      (row.kind === "folder" && row.id === prefabsId
                        ? prefabDrop(row.id)
                        : row.kind === "scene"
                          ? dropProps(row.id, into)
                          : dropProps(into)))}
                    onClick={(e) => {
                      if (renaming === row.id || e.metaKey || e.ctrlKey || e.shiftKey) return;
                      slicerImage.set(row.kind === "image" ? row.id : null);
                      // Only scenes take you somewhere, so only they wait for a double-click.
                      if (!isSceneRow(row)) activate(row);
                    }}
                    onDoubleClick={() => {
                      if (renaming === row.id) return;
                      if (isSceneRow(row)) openScene(row.id);
                      else if (row.kind === "image") openSpriteEditor(row.id);
                    }}
                    style={indent}
                    className={cn(
                      ROW,
                      "data-moving:ring-2 data-moving:ring-ring data-moving:ring-inset",
                      selected ? "bg-accent text-accent-fg" : "hover:bg-accent/60",
                      hidden && "text-muted-fg",
                      lifted.includes(row.id) && "opacity-50",
                      (row.kind === "folder" || row.kind === "scene") &&
                        dropInto === row.id &&
                        "bg-info/15 outline-solid outline-1 -outline-offset-1 outline-info",
                    )}
                  >
                    <IndentGuides levels={guides.get(key)} step={12} pad={4} />
                    <RiArrowRightSLine
                      onClick={(e) => {
                        if (row.kind !== "scene" || !opens(row)) return;
                        e.stopPropagation();
                        toggle(row.id);
                      }}
                      className={cn(
                        "size-4 shrink-0 transition-transform",
                        !opens(row) && "invisible",
                        opens(row) && row.open && "rotate-90",
                      )}
                    />
                    <span className="relative flex shrink-0">
                      <FileRowIcon row={row} />
                      {row.kind === "scene" && row.id === liveScene && (
                        <span
                          aria-hidden
                          className={cn(
                            "absolute -right-0.5 -bottom-0.5 size-1.5 rounded-full bg-success ring-1",
                            selected ? "ring-accent" : "ring-card group-hover:ring-accent",
                          )}
                        />
                      )}
                    </span>
                    {renaming === row.id ? (
                      <FileRenameBox
                        row={row}
                        onFinish={(name, rename) => {
                          if (name !== null) rename(name);
                          setRenaming(null);
                        }}
                      />
                    ) : (
                      <PointerHint whenCut label={nameOf(row)}>
                        <span
                          className={cn(
                            "truncate",
                            (row.kind === "file" || row.kind === "baseScript") && "font-mono",
                          )}
                        >
                          {nameOf(row)}
                        </span>
                      </PointerHint>
                    )}
                    {isSceneRow(row) && isPrefab(project, row.scene) && <PrefabMark />}
                    {row.kind === "builtIn" && (
                      <span className="ml-auto shrink-0 text-2xs text-muted-fg">Built in</span>
                    )}
                    {row.kind === "file" &&
                      (row.id === main || row.file.autoload || row.file.server) && (
                        <span className="ml-auto text-2xs text-muted-fg">
                          {row.id === main ? "Main" : row.file.server ? "Server" : "Autoload"}
                        </span>
                      )}
                  </RowListItem>
                );
              }}
            </RowList>
          }
        />
        {menuRow ? (
          <FileRowMenu
            row={menuRow}
            group={rowsFor(menuRow)}
            main={main}
            onRename={() => setRenaming(menuRow.id)}
            onOpenFolder={() => toggle(menuRow.id, true)}
            onRemoveRows={removeRows}
            onCut={cut}
            onCopy={copy}
            onPaste={() => paste(menuRow)}
          />
        ) : (
          <ContextMenuContent className="min-w-52">
            <NewItems />
            <ContextMenuSeparator />
            <ClipboardItems
              count={chosenItems.length}
              noCut={!chosenItems.length}
              noCopy={!chosenItems.length}
              onCut={() => cut(chosenItems)}
              onCopy={() => copy(chosenItems)}
              onPaste={() => paste()}
            />
            <ContextMenuSeparator />
            <FilesViewMenu />
            <ContextMenuSeparator />
            <ProjectSettingsItem />
          </ContextMenuContent>
        )}
      </ContextMenu>
    </div>
  );
}
