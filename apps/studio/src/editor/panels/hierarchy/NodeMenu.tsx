import {
  RiAddLine,
  RiArrowDownLine,
  RiArrowUpLine,
  RiBox3Line,
  RiBriefcase4Line,
  RiBrushLine,
  RiClipboardLine,
  RiDeleteBinLine,
  RiEditLine,
  RiExchangeLine,
  RiExternalLinkLine,
  RiFileAddLine,
  RiFileCodeLine,
  RiFileCopy2Line,
  RiFileCopyLine,
  RiFocus3Line,
  RiGlobalLine,
  RiInformationLine,
  RiLockLine,
  RiNodeTree,
  RiParagraph,
  RiScissorsCutLine,
} from "@remixicon/react";
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
} from "@sprocket/ui/chrome/context-menu";
import {
  locateNode,
  nodeSpec,
  seenByAll,
  showsSubscenes,
  type SceneNode,
} from "../../../project/model.ts";
import { subsceneIds } from "../../../project/instances.ts";
import { saveNodeToBackpack } from "../../../project/backpackNodes.ts";
import { makePrefab, openScene } from "../../scene/prefabMode.ts";
import { projectSceneWord, projectPrefabWord } from "../../../project/appProject.ts";
import { paragraphParts } from "../../../project/paragraph.ts";
import { store } from "../../../project/store.ts";
import { shortcut } from "../../shell/commands.ts";
import { CommandMenuItem } from "../../../ui/CommandMenuItem.tsx";
import { useRowKeys } from "../../../ui/rowKeys.ts";
import { createNodeRequest } from "../../scene/createNodeDialog.ts";
import { openScript, revealInspector } from "../../shell/dock/dock.ts";
import {
  drawnInSceneView,
  openInSpriteEditor,
  showInSceneView,
  spriteImageOf,
} from "../preview.ts";

const sceneNameOf = (id: string) =>
  store.state.project.scenes.find((s) => s.id === id)?.name ??
  projectSceneWord(store.state.project, { capital: true });

/** The scenes that a Subscenes node shows, to edit one of them. */
function OpenSubscene({ node }: { node: SceneNode }) {
  const { project } = store.state;
  if (!showsSubscenes(node.type)) return null;
  const ids = subsceneIds(project, node);
  const word = projectSceneWord(project, { capital: true, sub: true });
  if (ids.length < 2)
    return (
      <ContextMenuItem
        disabledWhy={ids.length ? undefined : "It doesn't show any yet."}
        onClick={() => openScene(ids[0]!, true)}
      >
        <RiExternalLinkLine /> Open {ids.length ? sceneNameOf(ids[0]!) : word}
      </ContextMenuItem>
    );
  return (
    <ContextMenuSub>
      <ContextMenuSubTrigger>
        <RiExternalLinkLine /> Open {word}
      </ContextMenuSubTrigger>
      <ContextMenuSubContent className="min-w-40">
        {ids.map((id, index) => (
          <ContextMenuItem key={`${id}:${index}`} onClick={() => openScene(id, true)}>
            {sceneNameOf(id)}
          </ContextMenuItem>
        ))}
      </ContextMenuSubContent>
    </ContextMenuSub>
  );
}

export function NodeMenu({
  node,
  isRoot,
  siblings,
  ids,
  count = 1,
  onRename,
  onDuplicate,
  onDelete,
  onCut,
  onCopy,
  onPaste,
}: {
  node: SceneNode;
  isRoot: boolean;
  siblings?: SceneNode[];
  /** The nodes the menu acts on. */
  ids: string[];
  /** How many nodes the menu acts on; Rename, Open and the like need one. */
  count?: number;
  onRename: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onCut: () => void;
  onCopy: () => void;
  onPaste: () => void;
}) {
  const at = siblings?.findIndex((c) => c.id === node.id) ?? -1;
  const many = count > 1;
  const keys = useRowKeys();
  return (
    <ContextMenuContent className="min-w-52">
      {!many && nodeSpec(node.type).canHaveChildren && !node.instance && (
        <ContextMenuItem onClick={() => createNodeRequest.set({ kind: "add", parentId: node.id })}>
          <RiNodeTree /> Add Child Node…
        </ContextMenuItem>
      )}
      <ContextMenuItem
        onClick={() => createNodeRequest.set({ kind: "add", parentId: null, afterId: node.id })}
      >
        <RiAddLine /> Add Node…
        <ContextMenuShortcut>{shortcut("Mod+Alt+A")}</ContextMenuShortcut>
      </ContextMenuItem>
      {many ? null : node.instance ? (
        <ContextMenuItem onClick={() => openScene(node.instance!, true)}>
          <RiExternalLinkLine /> Open {sceneNameOf(node.instance)}
        </ContextMenuItem>
      ) : (
        <ContextMenuItem onClick={() => createNodeRequest.set({ kind: "change", nodeId: node.id })}>
          <RiExchangeLine /> Change Type…
        </ContextMenuItem>
      )}
      {!many && <OpenSubscene node={node} />}
      {paragraphParts(store.state.project, ids) && (
        <ContextMenuItem onClick={() => store.wrapInParagraph(ids)}>
          <RiParagraph /> Wrap in Paragraph
        </ContextMenuItem>
      )}
      {!many && node.type === "Sprite" && (
        <ContextMenuItem
          disabledWhy={spriteImageOf(node) ? undefined : "This sprite has no image."}
          onClick={() => openInSpriteEditor(node)}
        >
          <RiBrushLine /> Open in Sprite Editor
        </ContextMenuItem>
      )}
      {!many && drawnInSceneView(node) && (
        <ContextMenuItem onClick={() => showInSceneView(node)}>
          <RiFocus3Line /> Show in Scene View
          <ContextMenuShortcut>F</ContextMenuShortcut>
        </ContextMenuItem>
      )}
      <ContextMenuSeparator />
      {!many && (
        <ContextMenuItem onClick={() => openScript(store.addScript(node.id) ?? node.id)}>
          <RiFileAddLine /> Add Script
        </ContextMenuItem>
      )}
      {!many && !!node.scripts?.length && (
        <ContextMenuItem onClick={() => openScript(node.id)}>
          <RiFileCodeLine /> Open Script
          <ContextMenuShortcut>{keys.open}</ContextMenuShortcut>
        </ContextMenuItem>
      )}
      {!many && (
        <ContextMenuItem
          disabledWhy={
            !node.public &&
            seenByAll(locateNode(store.state.project, node.id)?.scene.root ?? null, node)
              ? "Every script in the scene can already use it."
              : undefined
          }
          onClick={() => store.setNodePublic(node.id, !node.public)}
        >
          {node.public ? <RiLockLine /> : <RiGlobalLine />}
          {node.public ? "Make Private" : "Make Public"}
        </ContextMenuItem>
      )}
      <CommandMenuItem id="node.togglePickable" />
      {!many && <ContextMenuSeparator />}
      <ContextMenuItem
        disabledWhy={many ? "Select one node to rename it." : undefined}
        onClick={onRename}
      >
        <RiEditLine /> Rename
        <ContextMenuShortcut>{keys.rename}</ContextMenuShortcut>
      </ContextMenuItem>
      <ContextMenuItem
        disabledWhy={isRoot && !many ? "The root node can't be cut." : undefined}
        onClick={onCut}
      >
        <RiScissorsCutLine /> {many ? `Cut ${count} Nodes` : "Cut"}
        <ContextMenuShortcut>{shortcut("Mod+X")}</ContextMenuShortcut>
      </ContextMenuItem>
      <ContextMenuItem onClick={onCopy}>
        <RiFileCopyLine /> {many ? `Copy ${count} Nodes` : "Copy"}
        <ContextMenuShortcut>{shortcut("Mod+C")}</ContextMenuShortcut>
      </ContextMenuItem>
      <ContextMenuItem
        disabledWhy={!store.canPasteNodes ? "Copy or cut a node first" : undefined}
        onClick={onPaste}
      >
        <RiClipboardLine /> Paste
        <ContextMenuShortcut>{shortcut("Mod+V")}</ContextMenuShortcut>
      </ContextMenuItem>
      <ContextMenuItem
        disabledWhy={isRoot && !many ? "The root node can't be duplicated." : undefined}
        onClick={onDuplicate}
      >
        <RiFileCopy2Line /> {many ? `Duplicate ${count} Nodes` : "Duplicate"}
        <ContextMenuShortcut>{shortcut("Mod+D")}</ContextMenuShortcut>
      </ContextMenuItem>
      <ContextMenuItem
        disabledWhy={
          many
            ? "Select one node to move it."
            : isRoot
              ? "The root node can't move."
              : at <= 0
                ? "It's already first."
                : undefined
        }
        onClick={() => store.moveNode(node.id, -1)}
      >
        <RiArrowUpLine /> Move Up
        <ContextMenuShortcut>{shortcut("Alt+ArrowUp")}</ContextMenuShortcut>
      </ContextMenuItem>
      <ContextMenuItem
        disabledWhy={
          many
            ? "Select one node to move it."
            : isRoot
              ? "The root node can't move."
              : !siblings || at >= siblings.length - 1
                ? "It's already last."
                : undefined
        }
        onClick={() => store.moveNode(node.id, 1)}
      >
        <RiArrowDownLine /> Move Down
        <ContextMenuShortcut>{shortcut("Alt+ArrowDown")}</ContextMenuShortcut>
      </ContextMenuItem>
      {!many && !node.instance && (
        <ContextMenuItem onClick={() => makePrefab(node.id)}>
          <RiBox3Line /> Save as {projectPrefabWord(store.state.project, { capital: true })}
        </ContextMenuItem>
      )}
      {!many && (
        <ContextMenuItem onClick={() => void saveNodeToBackpack(node.id)}>
          <RiBriefcase4Line /> Save to Backpack
        </ContextMenuItem>
      )}
      {!many && <CommandMenuItem id="node.references" />}
      <ContextMenuItem onClick={() => revealInspector(node.id)}>
        <RiInformationLine /> Reveal in Inspector
      </ContextMenuItem>
      <ContextMenuSeparator />
      <ContextMenuItem variant="destructive" onClick={onDelete}>
        <RiDeleteBinLine /> {many ? `Delete ${count} Nodes` : "Delete"}
        <ContextMenuShortcut>{shortcut("Delete")}</ContextMenuShortcut>
      </ContextMenuItem>
    </ContextMenuContent>
  );
}
