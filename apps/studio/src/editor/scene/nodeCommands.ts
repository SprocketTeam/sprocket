import {
  RiAddLine,
  RiArrowDownLine,
  RiArrowUpLine,
  RiBox3Line,
  RiBriefcase4Line,
  RiBrushLine,
  RiCheckboxMultipleLine,
  RiClipboardLine,
  RiCrosshair2Line,
  RiCursorLine,
  RiDeleteBinLine,
  RiEditLine,
  RiExchangeLine,
  RiExternalLinkLine,
  RiFileAddLine,
  RiFileCodeLine,
  RiFileCopy2Line,
  RiFileCopyLine,
  RiGlobalLine,
  RiInformationLine,
  RiListCheck2,
  RiParagraph,
  RiLockLine,
  RiPencilLine,
  RiScissorsCutLine,
} from "@remixicon/react";
import {
  findParent,
  locateNode,
  nameProblem,
  nodeSpec,
  seenByAll,
  type SceneNode,
} from "../../project/model.ts";
import { previewTitle, projectPrefabWord, projectSceneWord } from "../../project/appProject.ts";
import { saveNodeToBackpack } from "../../project/backpackNodes.ts";
import { paragraphParts } from "../../project/paragraph.ts";
import { editedScene, store } from "../../project/store.ts";
import { openInSpriteEditor, spriteImageOf } from "../panels/preview.ts";
import type { Command } from "../shell/commands.ts";
import { openScript, revealInspector, revealScene } from "../shell/dock/dock.ts";
import { dockPanelAllowed } from "../shell/dock/views.ts";
import { askText } from "../shell/quickPick.ts";
import { findAllReferences } from "../shell/references.ts";
import { changePickable } from "./changeProps.ts";
import { createNodeRequest } from "./createNodeDialog.ts";
import {
  applySelection,
  currentSelection,
  nodeSelection,
  selectAllNodes,
} from "./nodeSelection.ts";
import { canUseLive, enterLiveGroup, leaveLiveGroup, liveGroup } from "./liveGroup.ts";
import { pickingNode, togglePickNode } from "./pickNode.ts";
import { makePrefab, openScene } from "./prefabMode.ts";
import { combinedViews, switchView, viewMode } from "./viewMode.ts";

/** The nodes picked in the scene, the selected one first. */
function picked(): SceneNode[] {
  const { selectedId, project } = store.state;
  const { ids } = currentSelection(nodeSelection.get(), selectedId);
  return [selectedId, ...[...ids].filter((id) => id !== selectedId)].flatMap(
    (id) => (id && locateNode(project, id)?.node) || [],
  );
}

const rootOf = (id: string) => locateNode(store.state.project, id)?.scene.root ?? null;
const isRoot = (node: SceneNode) => rootOf(node.id)?.id === node.id;

const one =
  (test: (node: SceneNode) => boolean = () => true) =>
  () => {
    const nodes = picked();
    return nodes.length === 1 && test(nodes[0]!);
  };
const some =
  (test: (node: SceneNode) => boolean = () => true) =>
  () =>
    picked().some(test);

const onFirst = (work: (node: SceneNode) => void) => () => {
  const node = picked()[0];
  if (node) work(node);
};

const nodesWord = () => (picked().length > 1 ? `${picked().length} Nodes` : "Node");

function selectCopies(ids: string[]) {
  if (ids.length) applySelection({ ids: new Set(ids), lead: ids.at(-1)! });
}

function canMove(node: SceneNode, by: 1 | -1) {
  const siblings = findParent(rootOf(node.id), node.id)?.children ?? [];
  return !!siblings[siblings.findIndex((n) => n.id === node.id) + by];
}

const SCENE_COMMANDS: Command[] = [
  {
    id: "scene.pickNode",
    get title() {
      return pickingNode.get()
        ? "Stop Picking Node"
        : `Pick Node in ${previewTitle(store.state.project)}`;
    },
    get menuTitle() {
      return pickingNode.get() ? "Stop Picking Node" : "Pick Node";
    },
    group: "Scene",
    icon: RiCrosshair2Line,
    keywords: "inspect select element",
    when: () => dockPanelAllowed("preview") && store.state.project.scenes.some((s) => s.root),
    run: () => {
      store.setRunnerOpen(false);
      togglePickNode();
    },
  },
  {
    id: "scene.switchView",
    get title() {
      return viewMode.get() === "edit" ? "Stop Editing" : "Edit in View";
    },
    group: "Scene",
    icon: RiPencilLine,
    keywords: "toggle edit play scene game view",
    when: combinedViews,
    run: switchView,
  },
  {
    id: "scene.useSubscene",
    get title() {
      const word = projectSceneWord(store.state.project, { capital: true, sub: true });
      return liveGroup() ? `Stop Using ${word}` : `Use Running ${word}`;
    },
    group: "Scene",
    icon: RiCursorLine,
    keywords: "interact live press click",
    when: () => !!liveGroup() || canUseLive(store.state, store.state.selectedId),
    run: () => {
      if (liveGroup()) return leaveLiveGroup();
      revealScene();
      enterLiveGroup(store.state.selectedId);
    },
  },
];

export const NODE_COMMANDS: Command[] = [
  ...SCENE_COMMANDS,
  {
    id: "node.addChild",
    title: "Add Child Node…",
    group: "Node",
    icon: RiAddLine,
    keywords: "new create",
    when: one((n) => nodeSpec(n.type).canHaveChildren && !n.instance),
    run: onFirst((n) => createNodeRequest.set({ kind: "add", parentId: n.id })),
  },
  {
    id: "node.wrapInParagraph",
    title: "Wrap in Paragraph",
    group: "Node",
    icon: RiParagraph,
    keywords: "text sentence inline link label group",
    when: () =>
      !!paragraphParts(
        store.state.project,
        picked().map((n) => n.id),
      ),
    run: () => store.wrapInParagraph(picked().map((n) => n.id)),
  },
  {
    id: "node.changeType",
    title: "Change Node Type…",
    group: "Node",
    icon: RiExchangeLine,
    when: one((n) => !n.instance),
    run: onFirst((n) => createNodeRequest.set({ kind: "change", nodeId: n.id })),
  },
  {
    id: "node.rename",
    title: "Rename Node…",
    group: "Node",
    icon: RiEditLine,
    when: one(),
    run: onFirst((n) =>
      askText({
        title: `Rename ${n.name}`,
        placeholder: "Node name",
        icon: RiEditLine,
        problem: (name) => nameProblem(rootOf(n.id), n.id, name),
        done: (name) => store.renameNode(n.id, name),
      }),
    ),
  },
  {
    id: "node.references",
    title: "Find References to Node",
    menuTitle: "Find All References",
    group: "Node",
    icon: RiListCheck2,
    keywords: "uses usages scripts",
    when: one(),
    run: onFirst((n) => findAllReferences({ kind: "node", id: n.id })),
  },
  {
    id: "node.cut",
    get title() {
      return `Cut ${nodesWord()}`;
    },
    group: "Node",
    icon: RiScissorsCutLine,
    when: some((n) => !isRoot(n)),
    run: () => store.cutNodes(picked().map((n) => n.id)),
  },
  {
    id: "node.copy",
    get title() {
      return `Copy ${nodesWord()}`;
    },
    group: "Node",
    icon: RiFileCopyLine,
    when: some(),
    run: () => store.copyNodes(picked().map((n) => n.id)),
  },
  {
    id: "node.paste",
    title: "Paste Node",
    group: "Node",
    icon: RiClipboardLine,
    when: () => store.canPasteNodes,
    run: () => selectCopies(store.pasteNodes(picked()[0]?.id)),
  },
  {
    id: "node.duplicate",
    get title() {
      return `Duplicate ${nodesWord()}`;
    },
    group: "Node",
    icon: RiFileCopy2Line,
    keywords: "clone copy",
    when: some((n) => !isRoot(n)),
    run: () => selectCopies(store.duplicateNodes(picked().map((n) => n.id))),
  },
  {
    id: "node.delete",
    get title() {
      return `Delete ${nodesWord()}`;
    },
    group: "Node",
    icon: RiDeleteBinLine,
    destructive: true,
    keywords: "remove",
    when: some(),
    run: () => store.deleteNodes(picked().map((n) => n.id)),
  },
  {
    id: "node.selectAll",
    title: "Select All Nodes",
    group: "Node",
    icon: RiCheckboxMultipleLine,
    when: () => !!editedScene(store.state)?.root,
    run: () => {
      const root = editedScene(store.state)?.root;
      if (root) selectAllNodes(root);
    },
  },
  {
    id: "node.moveUp",
    title: "Move Node Up",
    group: "Node",
    icon: RiArrowUpLine,
    keywords: "order front",
    when: one((n) => canMove(n, -1)),
    run: onFirst((n) => store.moveNode(n.id, -1)),
  },
  {
    id: "node.moveDown",
    title: "Move Node Down",
    group: "Node",
    icon: RiArrowDownLine,
    keywords: "order back",
    when: one((n) => canMove(n, 1)),
    run: onFirst((n) => store.moveNode(n.id, 1)),
  },
  {
    id: "node.addScript",
    title: "Add Script to Node",
    group: "Node",
    icon: RiFileAddLine,
    keywords: "new attach",
    when: one(),
    run: onFirst((n) => openScript(store.addScript(n.id) ?? n.id)),
  },
  {
    id: "node.openScript",
    title: "Open Node's Script",
    group: "Node",
    icon: RiFileCodeLine,
    when: one((n) => !!n.scripts?.length),
    run: onFirst((n) => openScript(n.id)),
  },
  {
    id: "node.togglePublic",
    get title() {
      return picked()[0]?.public ? "Make Node Private" : "Make Node Public";
    },
    group: "Node",
    get icon() {
      return picked()[0]?.public ? RiLockLine : RiGlobalLine;
    },
    when: one((n) => !!n.public || !seenByAll(rootOf(n.id), n)),
    run: onFirst((n) => store.setNodePublic(n.id, !n.public)),
  },
  {
    id: "node.togglePickable",
    get title() {
      return picked()[0]?.unpickable ? "Make Pickable" : "Make Unpickable";
    },
    group: "Node",
    icon: RiCursorLine,
    keywords: "click through scene view select",
    when: some(),
    run: () => {
      const nodes = picked();
      const pickable = !!nodes[0]?.unpickable;
      store.together(() => {
        for (const n of nodes) changePickable(n.id, pickable);
      });
    },
  },
  {
    id: "node.openInstance",
    get title() {
      const id = picked()[0]?.instance;
      return `Open ${store.state.project.scenes.find((s) => s.id === id)?.name ?? "Placed Scene"}`;
    },
    group: "Node",
    icon: RiExternalLinkLine,
    when: one((n) => !!n.instance),
    run: onFirst((n) => n.instance && openScene(n.instance, true)),
  },
  {
    id: "node.saveAsPrefab",
    get title() {
      return `Save Node as ${projectPrefabWord(store.state.project, { capital: true })}`;
    },
    group: "Node",
    icon: RiBox3Line,
    when: one((n) => !n.instance),
    run: onFirst((n) => makePrefab(n.id)),
  },
  {
    id: "node.saveToBackpack",
    title: "Save Node to Backpack",
    group: "Node",
    icon: RiBriefcase4Line,
    when: one(),
    run: onFirst((n) => void saveNodeToBackpack(n.id)),
  },
  {
    id: "node.openInSpriteEditor",
    title: "Open Node in Sprite Editor",
    group: "Node",
    icon: RiBrushLine,
    keywords: "image draw paint",
    when: one((n) => n.type === "Sprite" && !!spriteImageOf(n)),
    run: onFirst((n) => openInSpriteEditor(n)),
  },
  {
    id: "node.reveal",
    title: "Reveal Node in Inspector",
    group: "Node",
    icon: RiInformationLine,
    keywords: "properties show",
    when: one(),
    run: onFirst((n) => revealInspector(n.id)),
  },
];
