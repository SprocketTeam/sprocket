import { blockStacksJson, restoreBlockStacks } from "../blocks/undoBridge.ts";
import { unstoredTab } from "../editor/shell/closeGuard.ts";
import type { HistoryEntry } from "../project/history.ts";
import { findScene, sceneOfNode, type Project } from "../project/model.ts";
import { store } from "../project/store.ts";
import { devFlag } from "./flags.ts";

// Development only: a code change that reloads the page keeps the open project's undo history
// and selection, and skips the leave prompt once the project is saved.

const KEY = "sprocket:dev:kept-work";
// Long enough for the changed modules to load before the reload they ask for.
const HOT_WINDOW_MS = 10_000;
const FRESH_MS = 60_000;

type ProjectStep = HistoryEntry & { kind: "project" };
type KeptStep =
  | (Omit<ProjectStep, "before" | "after"> & { before: number; after: number })
  | (HistoryEntry & { kind: "blocks" });

interface Kept {
  workspace: string;
  at: number;
  projects: Project[];
  undo: KeptStep[];
  redo: KeptStep[];
  blocks: ReturnType<typeof blockStacksJson>;
  sceneId: string;
  selectedId: string;
}

const hot = import.meta.hot;

const reloadingForCode = () =>
  devFlag("keepWork") &&
  performance.now() - ((hot?.data.hotAt as number | undefined) ?? -Infinity) < HOT_WINDOW_MS;

/** True when this unload is a code change's reload and leaving loses nothing. */
export function skipsLeavePrompt() {
  if (!reloadingForCode() || unstoredTab()) return false;
  try {
    return store.secure().ok;
  } catch {
    return false;
  }
}

function pack(workspace: string, undo: HistoryEntry[], redo: HistoryEntry[]): Kept {
  const projects: Project[] = [];
  const index = new Map<Project, number>();
  const ref = (project: Project) => {
    let i = index.get(project);
    if (i === undefined) {
      i = projects.push(project) - 1;
      index.set(project, i);
    }
    return i;
  };
  const step = (e: HistoryEntry): KeptStep =>
    e.kind === "project" ? { ...e, before: ref(e.before), after: ref(e.after) } : e;
  let blocks: Kept["blocks"] = {};
  try {
    blocks = blockStacksJson();
  } catch {}
  return {
    workspace,
    at: Date.now(),
    projects,
    undo: undo.map(step),
    redo: redo.map(step),
    blocks,
    sceneId: store.state.sceneId,
    selectedId: store.state.selectedId,
  };
}

function keep() {
  const { workspace } = store.state;
  if (!workspace || !reloadingForCode()) return;
  store.secure();
  const { undo, redo } = store.history.stacks();
  // A long history of big projects can outgrow sessionStorage; keep what fits.
  for (const [u, r] of [
    [undo, redo],
    [undo.slice(-20), []],
    [[], []],
  ] as const) {
    try {
      sessionStorage.setItem(KEY, JSON.stringify(pack(workspace, [...u], [...r])));
      return;
    } catch {}
  }
}

function apply(kept: Kept) {
  const { history } = store;
  if (!history.canUndo() && !history.canRedo()) {
    const step = (e: KeptStep): HistoryEntry =>
      e.kind === "project"
        ? { ...e, before: kept.projects[e.before]!, after: kept.projects[e.after]! }
        : e;
    history.restore({ undo: kept.undo.map(step), redo: kept.redo.map(step) });
    restoreBlockStacks(kept.blocks);
  }
  const { project } = store.state;
  if (sceneOfNode(project, kept.selectedId)) store.select(kept.selectedId);
  else if (findScene(project, kept.sceneId)) store.editScene(kept.sceneId);
}

function restore() {
  let kept: Kept | null = null;
  try {
    kept = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as Kept | null;
    sessionStorage.removeItem(KEY);
  } catch {}
  if (!kept || Date.now() - kept.at > FRESH_MS) return;
  const found = kept;
  if (store.state.workspace === found.workspace) return apply(found);
  const off = store.subscribe(() => {
    if (store.state.workspace !== found.workspace) return;
    off();
    // After the editor has opened the workspace's own first selection.
    setTimeout(() => apply(found));
  });
  setTimeout(off, FRESH_MS);
}

function install() {
  const mark = () => {
    if (hot) hot.data.hotAt = performance.now();
  };
  hot?.on("vite:beforeUpdate", mark);
  hot?.on("vite:beforeFullReload", mark);
  window.addEventListener("pagehide", keep);
  hot?.dispose(() => window.removeEventListener("pagehide", keep));
  if (hot?.data.restored) return;
  if (hot) hot.data.restored = true;
  restore();
}

if (import.meta.env.DEV && typeof window !== "undefined") install();
