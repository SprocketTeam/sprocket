import type { AddPanelPositionOptions, IDockviewPanel } from "dockview-react";
import { allScripts, findScript, isFileId, locateNode, scriptsOf } from "../../../project/model.ts";
import { store } from "../../../project/store.ts";
import {
  BLOCKS,
  caretBlock,
  lastScriptView,
  rememberScriptView,
  allViews,
  pickView,
  revealBlockLine,
  scriptViews,
  viewOf,
} from "../../panels/scriptView.ts";
import { workspaceViews } from "./views.ts";
import { editorPosition, focusedWindowGroup } from "./lookup.ts";
import { addEditorPanel } from "./tabs.ts";
import { state } from "./state.ts";
import { provideBlocksHost } from "../../../blocks/host.ts";

export function scriptPanelId(id: string) {
  return `script:${id}`;
}

export function scriptTitle(id: string) {
  const { project } = store.state;
  const script = findScript(project, id)?.script;
  if (script) return `${script.name}.ts`;
  const node = locateNode(project, id)?.node;
  return node ? `${node.name}.ts` : "Script";
}

export function resolveScript(id: string) {
  const { project } = store.state;
  if (findScript(project, id)) return id;
  const standIn = allScripts(project).find(
    (ref) => (ref.base || isFileId(ref.node.id)) && ref.node.id === id,
  );
  if (standIn) return standIn.script.id;
  const node = locateNode(project, id)?.node;
  return (node && scriptsOf(project, node)[0]?.id) ?? id;
}

export interface ScriptParams {
  scriptId: string;
  /** Like VS Code's preview tabs: italic, and the next transient open takes its place. */
  transient?: boolean;
  /** "blocks" or a view language's id. */
  view?: string;
}

const isTransient = (panel: IDockviewPanel) =>
  panel.id.startsWith("script:") && (panel.params as ScriptParams | undefined)?.transient === true;

/** The view a script's tab shows, or would open in. */
export function scriptViewOf(scriptId: string) {
  const script = findScript(store.state.project, scriptId)?.script;
  const panel = state.dock?.getPanel(scriptPanelId(scriptId));
  // A lesson shows its scripts the way it was written, whatever was picked last.
  const opens = script?.code || store.state.owner ? viewOf(script) : lastScriptView();
  const wanted = (panel?.params as ScriptParams | undefined)?.view ?? opens;
  return pickView(wanted, allViews(workspaceViews().typescript));
}

/** Goes to a block, in the view its script is shown in. */
export function showBlock(scriptId: string, blockId: string) {
  const view = scriptViewOf(scriptId);
  openScript(scriptId);
  if (!blockId) return;
  if (view !== BLOCKS) return revealBlockLine(scriptId, blockId);
  // Let a newly opened editor mount before asking it to reveal.
  requestAnimationFrame(() => store.reveal(scriptId, blockId));
}

export function openScript(
  target: string,
  { transient = false, view }: { transient?: boolean; view?: string } = {},
) {
  if (!state.dock) return;
  const scriptId = resolveScript(target);
  const id = scriptPanelId(scriptId);
  const existing = state.dock.getPanel(id);
  if (existing) {
    if (!transient) pinScript(scriptId);
    if (view) existing.api.updateParameters({ view });
    return existing.api.setActive();
  }
  // Only one transient tab at a time: a new one takes the old one's place.
  const window = focusedWindowGroup();
  const old = transient
    ? state.dock.panels.find((p) => isTransient(p) && (!window || p.group === window))
    : undefined;
  const position: AddPanelPositionOptions | undefined = old
    ? { referenceGroup: old.group.id, direction: "within", index: old.group.panels.indexOf(old) }
    : editorPosition();
  addEditorPanel({
    id,
    component: "script",
    tabComponent: "script",
    params: {
      scriptId,
      view: view ?? scriptViewOf(scriptId),
      ...(transient && { transient: true }),
    } satisfies ScriptParams,
    title: scriptTitle(scriptId),
    ...(position && { position }),
  });
  if (old) state.dock.removePanel(old);
}

/** The focused script tab's view, and a way to change it. */
export function activeScriptTab() {
  const panel = state.dock?.activePanel;
  if (!panel?.id.startsWith("script:")) return null;
  const views = allViews(workspaceViews().typescript);
  return {
    scriptId: panel.id.slice("script:".length),
    views,
    /** The ones the tab's Blocks | Code switch cycles through. */
    switchViews: scriptViews(workspaceViews().typescript),
    view: pickView((panel.params as ScriptParams | undefined)?.view, views),
    show: (view: string) => {
      rememberScriptView(view);
      panel.api.updateParameters({ view });
    },
  };
}

/** The block selected in the active script tab: Blocks' selection, or the text view's caret. */
export function selectionInScript(tab = activeScriptTab()) {
  if (!tab) return undefined;
  const selected = store.state.selectedBlock;
  const inBlocks = selected?.scriptId === tab.scriptId ? selected.blockId : undefined;
  return tab.view === BLOCKS ? inBlocks : (caretBlock(tab.scriptId) ?? inBlocks);
}

/** Shows `blockId` (or the active tab's selection) in another view of its script. */
export function viewSelectionIn(view: string, at?: { scriptId: string; blockId: string }) {
  const tab = activeScriptTab();
  const scriptId = at?.scriptId ?? tab?.scriptId;
  const blockId = at?.blockId ?? selectionInScript(tab);
  if (!scriptId || !blockId) return;
  if (view === BLOCKS) {
    openScript(scriptId, { view });
    store.reveal(scriptId, blockId);
    return;
  }
  store.selectBlock({ scriptId, blockId });
  revealBlockLine(scriptId, blockId);
  openScript(scriptId, { view });
}

/** A transient script tab becomes a normal one once it's used. */
export function pinScript(scriptId: string) {
  const panel = state.dock?.getPanel(scriptPanelId(scriptId));
  if (panel && isTransient(panel)) panel.api.updateParameters({ scriptId, transient: false });
}

export function syncScriptTabs() {
  if (!state.dock) return;
  const scripts = state.dock.panels.filter((p) => p.id.startsWith("script:"));
  for (const panel of scripts) {
    const id = panel.id.slice("script:".length);
    const { project } = store.state;
    if (!findScript(project, id) && !locateNode(project, id)) {
      state.dock.removePanel(panel);
      continue;
    }
    const title = scriptTitle(id);
    if (panel.title !== title) panel.api.setTitle(title);
  }
}

provideBlocksHost({
  editVariable(scriptId, name) {
    const stores = findScript(store.state.project, scriptId)?.script.program.stores;
    const kind = stores?.some((s) => s.name === name) ? "storage" : "variable";
    store.openDialog({ kind, scriptId, name });
  },
  openScript: (scriptId) => openScript(scriptId),
  goToFunction(functionId) {
    const found = allScripts(store.state.project).find(({ script }) =>
      script.program.functions.some((f) => f.id === functionId),
    );
    if (!found) return;
    showBlock(found.script.id, functionId);
  },
  viewBlockIn(view, at) {
    if (workspaceViews().typescript) viewSelectionIn(view, at);
  },
});
