import { keepLiveChanges, readLiveChanges, viewKind, type LiveChanges } from "./liveChanges.ts";
import { projectSceneWord, projectPrefabWord } from "./appProject.ts";
import { editBuses, projectBuses } from "./buses.ts";
import { renameInTree, renameSceneIn } from "./propSearch.ts";
import { paragraphParts } from "./paragraph.ts";
import { bringScripts, folderNamed, type DraftNode } from "./scriptFiles.ts";
import { copyWithScripts, keepOwnEvents } from "./nodeCopies.ts";
import {
  addStyleFile,
  attachStyle,
  bringStyles,
  detachStyle,
  ownStyleProps,
  removeStyleFile,
  styleNameProblem,
  stylesInTree,
  updateStyle,
} from "./styles.ts";
import {
  collisionLayers,
  layersAfterRename,
  projectLayers,
  renameCollisionLayer,
  renameLayer,
  renamedLayer,
} from "./layers.ts";
import {
  check,
  findExtension,
  printTypeScript,
  typescript,
  type CheckResult,
  type PrintResult,
  type Program,
  type SceneInfo,
  type TextProblem,
  type CodeStyle,
  type TextSpans,
  type TextWarning,
  type ViewLanguage,
  type WorkspaceFeatures,
  type WorkspaceLayout,
  type WorkspaceViews,
  BUILTIN_RECORDS,
  codeName,
  NAME,
  tidyName,
  types,
  type Expr,
  type Value,
} from "@sprocket/lang";
import { writeValue } from "./startValues.ts";
import { Debouncer } from "@tanstack/pacer";
import { useMemo, useSyncExternalStore } from "react";
import { enclosingStatements, setEnabledExtensions } from "../blocks/completion.ts";
import type { BlockTheme } from "../blocks/palette.ts";
import type { Layout } from "../blocks/serialize.ts";
import {
  addModifier,
  allScripts,
  attachScript,
  baseScripts,
  canAttach,
  detachScript,
  mapFiles,
  removeFile,
  baseId,
  canPlace,
  isBaseId,
  isFileId,
  removeAttribute,
  moveModifier,
  modifiersOf,
  moveScript,
  updateBase,
  type BaseNode,
  type NodeScript,
  findBase,
  type ModifierName,
  type NodeClassName,
  copyTree,
  createNode,
  createScene,
  emptyProgram,
  filesInTree,
  findFile,
  findScene,
  findStyle,
  findScript,
  freshScriptName,
  locateNode,
  isMainScene,
  prefabProblem,
  isPrefab,
  withOwnScene,
  withPrefabsFolder,
  mainFile,
  mainScene,
  sceneOfNode,
  sceneWord,
  scriptNameProblem,
  scriptsOf,
  settingsOf,
  PROJECT_SETTINGS,
  uniqueSceneName,
  updateScene,
  updateScript,
  findNode,
  findParent,
  copyNode,
  isA,
  allNodes,
  sceneChain,
  attachedTo,
  nodeSpec,
  removeNode,
  reparentNode,
  shiftNode,
  sceneInfo,
  nameProblem,
  uniqueName,
  updateNode,
  type Asset,
  type Folder,
  type NodeType,
  type ExportChoices,
  type Project,
  sceneKind,
  fitsType,
  publicData,
  recordsFor,
  type FieldValue,
  type PropValue,
  type Scene,
  type ScriptFile,
  type StyleFile,
  type ScriptKind,
  type SceneNode,
} from "./model.ts";
import {
  adoptProjectId,
  adoptSaved,
  recordOpened,
  recordSaved,
  sameCode,
  sameProgram,
  scriptUnsaved,
} from "./savedScripts.ts";
import { changedScripts, History, keepUntouched, type HistoryEntry } from "./history.ts";
import { appIdOf } from "./appId.ts";
import { syncInstances, wouldLoop } from "./instances.ts";
import { withKeyValue } from "./eventEffects.ts";
import { copyOf, spawnedNode } from "./spawned.ts";
import type { Asked } from "./question.ts";
import { QUESTION_SCENE } from "./builtInScenes.ts";
import {
  freshFunctionName,
  freshVariableName,
  renameSoundRefs,
  saveFunction,
  createMissingVariable,
  missingType,
  saveVariable,
  type NewVariable,
} from "./refactor.ts";
import { renamedPublic, type Renames } from "./scopeRename.ts";
import { followRenames } from "./scriptReplace.ts";
import { isTaken, renameSymbol, symbolName, type SymbolTarget } from "./references.ts";
import { renamedSound } from "./sounds.ts";
import type { CloneView, LiveProps } from "./session.ts";
import { clockTime } from "../time.ts";
import { migrateProject } from "./migrate.ts";
import { emptyProject } from "./emptyProject.ts";
import { getSetting, onSettingsChange, setSetting } from "../settings.ts";
import { codeStyle, keepLayouts } from "./codeLayout.ts";
import { shownBlockBase, type BlockColors } from "../prefs.ts";
import { onSystemScheme } from "../preferences.ts";
import { fadeChange } from "../motion.ts";
import {
  apartFromCloud,
  commitsKey,
  findEntry,
  projectKey,
  timelineKey,
  updateEntry,
  type HandedInVersion,
} from "./files.ts";
import {
  assetRef,
  assetsOf,
  clearAssetRefs,
  findAsset,
  isImage,
  pruneAssets,
  replaceAssetRefs,
} from "./assets.ts";
import {
  copyAssetBytes,
  itemLabel,
  pasteItems,
  topItems,
  type FileClipboard,
} from "./fileClipboard.ts";
import { withAssets } from "./assetDrop.ts";
import { withCutFrames, type CutFrames } from "./cutSheet.ts";
import { fromJson, toJson } from "./json.ts";
import { setItemMakingRoom, timelineToStore } from "./storageRoom.ts";
import {
  findFolder,
  folderNameProblem,
  foldersOf,
  freeFolderName,
  moveItem,
  removeFolder,
  sceneMoveTarget,
  type Drop,
} from "./folders.ts";
import {
  protectWork,
  registerWork,
  saveFailed,
  saveSucceeded,
  type SaveResult,
} from "../errors/protect.ts";
import { newId } from "../id";
import { isLessonWorkspace, unsentLessons } from "./lessonWorkspace.ts";
import { emit } from "../listeners.ts";

/** Text that read back into the program, with where its nodes are; or why it didn't read. */
export type AppliedText =
  | { problem: TextProblem; spans?: undefined }
  | { problem?: undefined; spans: TextSpans; warnings?: TextWarning[] };

export interface Analysis {
  checked: CheckResult;
  /** The code it prints as, in the style from Settings. */
  text: PrintResult;
  /** The code with no style, which only its blocks change. */
  readonly plain: string;
  aliases: Map<string, string>;
  loose: string[];
  statementOf: Map<string, string>;
}

export interface TimelineEntry {
  id: number;
  time: number;
  label: string;
  project: Project;
  restoredFrom?: { id: number; time: number; label: string };
}

export interface Commit {
  id: number;
  time: number;
  message: string;
  project: Project;
}

export interface OutputLine {
  id: number;
  source: string;
  text: string;
  kind: "log" | "error" | "info";
  at?: { scriptId: string; blockId: string };
  count: number;
}

export interface StudioState {
  project: Project;
  /** The page or scene being edited: the Scene panel shows its tree, the Game shows it. */
  sceneId: string;
  selectedId: string;
  /** Goes up each time someone picks a node or a scene, or lets one go. */
  picks: number;
  /** What the Inspector shows: the selected node, the edited scene's settings, or the project's. */
  inspecting: "node" | "scene" | "project" | "style";
  /** While inspecting "scene", a scene other than the edited one, like a sibling subscene. */
  inspectedScene?: string;
  /** While inspecting "style", the style file. */
  inspectedStyle?: string;
  /** While playing, the page or scene that's showing. */
  playingScene: string | null;
  /** While playing, whether the editor views follow `playingScene` instead of `sceneId`. */
  followPlay: boolean;
  activeScript: string | null;
  analyses: Record<string, Analysis>;
  output: OutputLine[];
  running: boolean;
  recency: string[];
  selectedBlock: { scriptId: string; blockId: string } | null;
  /** `rename` opens the block's name for typing, for a block just made. */
  reveal: { scriptId: string; blockId: string; seq: number; rename?: boolean } | null;
  reloads: Record<string, number>;
  dialog: Dialog | null;
  blockTheme: BlockTheme;
  runnerOpen: boolean;
  /** Whether the Scene view, tree, and Inspector show what the running scripts change. */
  liveChanges: LiveChanges;
  /** While playing, what the app shows: the design plus whatever scripts and people changed. */
  live: LiveProps | null;
  clones: CloneView[];
  /** Where a smoothing camera's view is while playing. */
  view: { x: number; y: number } | null;
  /** While playing, the showing scene's tree with its level and spawned scenes placed in it. */
  playingTree: SceneNode | null;
  /** The question of an `ask` or `confirm` that waits for an answer. */
  asked: Asked | null;
  workspace: string;
  timeline: TimelineEntry[];
  commits: Commit[];
  /** The extension whose workspace this is, like a lesson in Academy. Null for your own projects. */
  owner: WorkspaceOwner | null;
  savedAt: number | null;
}

export interface WorkspaceOwner {
  extension: string;
  id: string;
  title: string;
  views: WorkspaceViews;
  /** The extension's own side panels, stacked with Game. */
  panels: string[];
  /** Narrows the add-block menu, as in `WorkspaceOptions.blocks`. */
  blocks?: string[];
  /** Other extensions that work here, as in `WorkspaceOptions.extensions`. */
  extensions: string[];
  /** The workspace it opened in, with the options above folded into its features (ADR 0045). */
  workspace?: OwnerWorkspace;
}

export interface OwnerWorkspace {
  title: string;
  icon?: string;
  features: WorkspaceFeatures;
  layout?: WorkspaceLayout;
  locked: boolean;
  forced: boolean;
}

export type Dialog =
  | { kind: "variable"; scriptId: string; name?: string }
  | { kind: "record"; scriptId: string; name?: string }
  | { kind: "storage"; scriptId: string; name?: string };

const TIMELINE_LIMIT = 25;
const TIMELINE_MERGE_MS = 30_000;
const RECENCY_KEY = "sprocket:recency";

function load<T>(key: string, fallback: () => T): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return fromJson<T>(raw);
  } catch {
    // Unreadable or blocked storage: start fresh.
  }
  return fallback();
}

// Key order differs between a parsed program and the one it came from.
const sortedJson = (value: unknown) =>
  JSON.stringify(value, (_, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)))
      : v,
  );

const sameJson = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b) || sortedJson(a) === sortedJson(b);

export const sameProject = (a: Project, b: Project) =>
  a === b || JSON.stringify(a) === JSON.stringify(b);

function loadTimeline(workspace: string): TimelineEntry[] {
  if (isLessonWorkspace(workspace)) return [];
  return load<TimelineEntry[]>(timelineKey(workspace), () => []).map((e) => ({
    ...e,
    project: migrateProject(e.project),
  }));
}

function loadCommits(workspace: string): Commit[] {
  return load<Commit[]>(commitsKey(workspace), () => []).map((c) => ({
    ...c,
    project: migrateProject(c.project),
  }));
}

function analyze(
  program: Program,
  scene: SceneInfo,
  className: string | undefined,
  aliases = new Map<string, string>(),
  loose: string[] = [],
): Analysis {
  const checked = check(program, scene);
  const print = (style?: CodeStyle) =>
    printTypeScript(program, checked.asyncFunctions, scene, { className, style });
  let plain: string | undefined;
  return {
    checked,
    text: print(codeStyle()),
    get plain() {
      return (plain ??= print().code);
    },
    aliases,
    loose,
    statementOf: enclosingStatements(program),
  };
}

function analyzeAll(
  project: Project,
  previous: Record<string, Analysis> = {},
): Record<string, Analysis> {
  const result: Record<string, Analysis> = {};
  for (const { scene, node, script } of allScripts(project)) {
    const old = previous[script.id];
    result[script.id] = analyze(
      script.program,
      sceneInfo(project, scene, node),
      script.name,
      old?.aliases,
      old?.loose,
    );
  }
  return result;
}

function projectNames(project: Project): string[] {
  const names = [project.name, ...project.scenes.map((s) => s.name)];
  for (const { node, script } of allScripts(project)) {
    names.push(node.name, script.name);
    const p = script.program;
    for (const list of [p.records, p.classes ?? [], p.stores ?? [], p.functions])
      for (const decl of list) names.push(decl.name);
    for (const g of p.globals) names.push(g.name);
  }
  for (const scene of project.scenes)
    for (const node of allNodes(scene.root)) names.push(node.name);
  return names;
}

// Game nodes start near the screen's top-left corner at the top (or in a Canvas),
// on the parent's own spot (0, 0) when nested.
// An instance keeps the props set on it; the rest follow its scene.
const overridden = (node: SceneNode, names: string[]): SceneNode =>
  node.instance
    ? { ...node, overrides: [...new Set([...(node.overrides ?? []), ...names])] }
    : node;

function centerIn(project: Project, root: SceneNode, parent: SceneNode) {
  // A plain Node's children draw right on the screen, as its own would at the top.
  const onScreen = parent.id === root.id || parent.type === "Canvas" || parent.type === "Node";
  if (!onScreen || (parent.id === root.id && isA(root.type, "Control"))) return { x: 0, y: 0 };
  const screen = parent.type === "Canvas" ? parent.props : project.settings;
  return {
    x: Math.round(Number(screen.width ?? 480) / 2),
    y: Math.round(Number(screen.height ?? 360) / 2),
  };
}

function startIn(root: SceneNode, parent: SceneNode) {
  const onScreen = parent.id === root.id || parent.type === "Canvas" || parent.type === "Node";
  if (!onScreen || (parent.id === root.id && isA(root.type, "Control"))) return { x: 0, y: 0 };
  return { x: 20, y: 20 };
}

type Listener = () => void;

function updateNodeIn(project: Project, id: string, update: Parameters<typeof updateNode>[2]) {
  if (isBaseId(id)) {
    const type = id.slice(baseId("" as NodeClassName).length) as NodeClassName;
    return updateBase(
      project,
      type,
      (b) => update(b as unknown as SceneNode) as unknown as BaseNode,
    );
  }
  const scene = sceneOfNode(project, id);
  if (!scene) return project;
  return updateScene(project, scene.id, (s) => ({
    ...s,
    root: s.root && updateNode(s.root, id, update),
  }));
}

class Store {
  private listeners = new Set<Listener>();
  private saver = new Debouncer(
    (workspace: string, project: Project, edited = true) =>
      this.persist(workspace, project, edited),
    { wait: 300 },
  );
  // Every Timeline entry is a whole project; writing them all on each keystroke adds up.
  private timelineSaver = new Debouncer(
    (workspace: string, timeline: TimelineEntry[]) => {
      // A lesson's lasts until the lesson closes.
      if (isLessonWorkspace(workspace)) return;
      try {
        localStorage.setItem(timelineKey(workspace), timelineToStore(timeline));
      } catch {
        // History is a convenience; losing it is fine.
      }
    },
    { wait: 1000 },
  );
  private dirty = false;
  private lastSave: SaveResult = { ok: true, at: null };

  private persist(workspace: string, project: Project, edited = true) {
    const lesson = isLessonWorkspace(workspace);
    // The account has it, so this device keeps no copy.
    if (lesson && !unsentLessons.has(workspace)) {
      if (workspace === this.state.workspace) this.dirty = false;
      this.lastSave = { ok: true, at: Date.now() };
      return;
    }
    try {
      setItemMakingRoom(projectKey(workspace), toJson(project), workspace);
    } catch (error) {
      // Storage full or blocked: the project stays in memory and a snapshot is kept elsewhere.
      this.lastSave = { ok: false, error };
      if (!lesson) saveFailed(workspace, project, error);
      return;
    }
    if (workspace === this.state.workspace && project === this.state.project) this.dirty = false;
    this.lastSave = { ok: true, at: Date.now() };
    saveSucceeded(workspace);
    try {
      const entry = findEntry(workspace);
      if (entry)
        updateEntry(workspace, {
          name: project.name,
          ...(edited && { modified: Date.now() }),
        });
    } catch {
      // The project itself is stored; the list entry catches up on the next save.
    }
  }

  secure(): SaveResult {
    this.timelineSaver?.flush();
    this.saver.cancel();
    if (this.dirty) this.persist(this.state.workspace, this.state.project);
    // A store kept across hot reloads was made before these fields existed.
    return this.lastSave ?? { ok: true, at: null };
  }
  private nextLine = 0;
  /** Output lines logged since the last redraw, sent together. */
  private pendingOutput: OutputLine[] | null = null;
  private revealSeq = 0;
  private starter: () => Project = emptyProject;
  state: StudioState;

  constructor() {
    // A route opens the real workspace before anything is shown.
    const workspace = "";
    const project = emptyProject();
    this.state = {
      project,
      sceneId: "",
      selectedId: "",
      picks: 0,
      inspecting: "node",
      playingScene: null,
      followPlay: true,
      activeScript: null,
      analyses: analyzeAll(project),
      output: [],
      running: false,
      recency: load(RECENCY_KEY, () => []),
      selectedBlock: null,
      reveal: null,
      reloads: {},
      dialog: null,
      blockTheme: shownBlockBase(),
      runnerOpen: false,
      liveChanges: readLiveChanges(),
      live: null,
      clones: [],
      view: null,
      playingTree: null,
      asked: null,
      workspace,
      timeline: [],
      commits: [],
      owner: null,
      savedAt: null,
    };
    this.nextTimelineId = Math.max(0, ...this.state.timeline.map((e) => e.id)) + 1;
  }

  private nextTimelineId = 1;

  private historyStore?: History<Project>;
  /** Every edit in order, project and blocks alike; Mod+Z steps back through it. */
  get history(): History<Project> {
    return (this.historyStore ??= new History<Project>());
  }
  private editKey = "";
  private canvasEdit = false;
  private chainEdit = false;
  private grouped: number | undefined;
  private replaying = false;
  private changeListeners = new Set<Listener>();

  /** Every change to the open project, also ones that aren't edits, like a restore or a git checkout. */
  onProjectChange(listener: Listener) {
    this.changeListeners.add(listener);
    return () => this.changeListeners.delete(listener);
  }

  private historyResets = new Set<Listener>();

  /** Called when the history starts over, as when another project opens. */
  onHistoryReset(listener: Listener) {
    this.historyResets.add(listener);
    return () => this.historyResets.delete(listener);
  }

  private editListeners = new Set<Listener>();

  onEdit(listener: Listener) {
    this.editListeners.add(listener);
    return () => this.editListeners.delete(listener);
  }

  private record(label: string, project: Project, restoredFrom?: TimelineEntry["restoredFrom"]) {
    const timeline = [...this.state.timeline];
    const last = timeline[timeline.length - 1];
    const now = Date.now();
    const merge = last && !restoredFrom && !last.restoredFrom && last.label === label;
    if (merge && now - last.time < TIMELINE_MERGE_MS) {
      timeline[timeline.length - 1] = { ...last, time: now, project };
    } else {
      timeline.push({
        id: this.nextTimelineId++,
        time: now,
        label,
        project,
        ...(restoredFrom && { restoredFrom }),
      });
    }
    this.state = { ...this.state, timeline: timeline.slice(-TIMELINE_LIMIT) };
    this.saveTimeline();
  }

  /** Returns a function that drops every Timeline change made since now. */
  timelineCheckpoint() {
    const saved = this.state.timeline;
    return () => {
      this.set({ timeline: saved });
      this.saveTimeline();
    };
  }

  private saveTimeline() {
    this.timelineSaver.maybeExecute(this.state.workspace, this.state.timeline);
  }

  /** The Timeline as a handed-in file carries it. */
  handInHistory(): HandedInVersion[] {
    return this.state.timeline.map(({ time, label, project }) => ({ time, label, project }));
  }

  /** A handed-in file's Timeline, in place of this workspace's own. */
  putHistory(workspace: string, history: HandedInVersion[]) {
    const timeline = history.slice(-TIMELINE_LIMIT).map((v, i) => ({ id: i + 1, ...v }));
    if (workspace !== this.state.workspace) {
      try {
        localStorage.setItem(timelineKey(workspace), timelineToStore(timeline));
      } catch {
        // Too big to keep; the project still opens.
      }
      return;
    }
    this.nextTimelineId = timeline.length + 1;
    this.set({ timeline });
    this.saveTimeline();
  }

  clearTimeline({ from = -Infinity, to = Infinity }: { from?: number; to?: number } = {}) {
    this.set({ timeline: this.state.timeline.filter((e) => e.time < from || e.time > to) });
    this.saveTimeline();
  }

  restore(entryId: number) {
    const { timeline, project } = this.state;
    const entry = timeline.find((e) => e.id === entryId);
    if (!entry || sameProject(entry.project, project)) return;
    // So the restore can be undone, the version it replaces must be on the Timeline.
    const last = timeline[timeline.length - 1];
    if (!last || !sameProject(last.project, project)) this.record("Before restoring", project);
    const source = entry.restoredFrom ?? { id: entry.id, time: entry.time, label: entry.label };
    this.replaceProject(entry.project, `Restored to ${clockTime(source.time)}`, source);
  }

  /** The newest version, while it's a restore that Undo would take back next. */
  undoableRestore() {
    const last = this.state.timeline.at(-1);
    const step = this.history.peekUndo();
    const next = step?.kind === "project" && step.label === last?.label;
    return last?.restoredFrom && next ? last : undefined;
  }

  /** Names the next edit, so Inspector and gizmo edits with the same key in a burst are one step. */
  private remember(key = "") {
    this.editKey = key;
  }

  private pushHistory(before: Project, after: Project, label: string) {
    const key = this.editKey;
    this.editKey = "";
    if (this.replaying || this.canvasEdit || before === after) return;
    const grouped = this.grouped !== undefined && this.grouped++ > 0;
    this.history.pushProject({
      label,
      key,
      before,
      after,
      at: Date.now(),
      chained: this.chainEdit || grouped,
    });
  }

  /** Runs several edits as one undo step, such as deleting or moving many files at once. */
  together(edits: () => void) {
    if (this.grouped !== undefined) return edits();
    this.grouped = 0;
    try {
      edits();
    } finally {
      this.grouped = undefined;
    }
  }

  /** Puts a project step's before (or after) back; scripts it didn't touch stay as they are. */
  applyHistory(entry: HistoryEntry<Project> & { kind: "project" }, direction: "undo" | "redo") {
    const current = this.state.project;
    const target = direction === "undo" ? entry.before : entry.after;
    const project = keepUntouched(target, entry.before, entry.after, current);
    const changed = changedScripts(current, project);
    const scene = findScene(project, this.state.sceneId) ?? mainScene(project);
    this.replaying = true;
    try {
      this.setProject(
        project,
        {
          sceneId: scene?.id ?? "",
          selectedId: this.keptSelection(scene),
          analyses: analyzeAll(project, this.state.analyses),
          reloads: {
            ...this.state.reloads,
            ...Object.fromEntries(changed.map((id) => [id, (this.state.reloads[id] ?? 0) + 1])),
          },
        },
        direction === "undo" ? "Undo" : "Redo",
      );
    } finally {
      this.replaying = false;
    }
    return changed;
  }

  // A copy the game spawned isn't in the project, so an undo or a restore leaves it selected.
  private keptSelection(scene: Scene | undefined) {
    const { selectedId } = this.state;
    return findNode(scene?.root ?? null, selectedId) || spawnedNode(this.state, selectedId)
      ? selectedId
      : (scene?.root?.id ?? "");
  }

  private replaceProject(
    project: Project,
    label?: string,
    restoredFrom?: TimelineEntry["restoredFrom"],
  ) {
    if (label && !restoredFrom) this.record(label, project);
    const scene = findScene(project, this.state.sceneId) ?? mainScene(project);
    const patch = {
      sceneId: scene?.id ?? "",
      selectedId: this.keptSelection(scene),
      analyses: analyzeAll(project),
      reloads: this.bumpedReloads(project),
    };
    // A restored version is an edit, with a step to undo.
    if (restoredFrom) return this.setProject(project, patch, label, restoredFrom);
    this.setProject(project, patch);
    emit(this.editListeners);
  }

  startFrom(template: Project, label: string) {
    this.replaceProject({ ...template, name: this.state.project.name }, label);
  }

  loadFromFile(project: Project, label: string) {
    this.replaceProject(project, label);
  }

  /** Puts a whole project in place from outside the store, like a git checkout. */
  restoreProject(project: Project, label: string) {
    this.replaceProject(project, label);
  }

  commit(message: string) {
    const commits = [
      ...this.state.commits,
      {
        id: Math.max(0, ...this.state.commits.map((c) => c.id)) + 1,
        time: Date.now(),
        message,
        project: this.state.project,
      },
    ];
    this.set({ commits });
    try {
      setItemMakingRoom(commitsKey(this.state.workspace), toJson(commits), this.state.workspace);
    } catch {
      // Storage full or blocked; the commit stays until the page closes.
    }
  }

  checkout(commitId: number) {
    const commit = this.state.commits.find((c) => c.id === commitId);
    if (commit) this.replaceProject(commit.project, `Went back to “${commit.message}”`);
  }

  /** Permissions aren't part of the project: they're granted per extension, in this browser. */
  addExtension(id: string) {
    const { project } = this.state;
    const extensions = [...new Set([...(project.extensions ?? []), id])];
    this.setProject({ ...project, extensions }, {}, `Added ${findExtension(id)?.name ?? id}`);
  }

  removeExtension(id: string) {
    const { project } = this.state;
    this.setProject(
      { ...project, extensions: (project.extensions ?? []).filter((e) => e !== id) },
      {},
      `Removed ${findExtension(id)?.name ?? id}`,
    );
  }

  discardFile(id: string, kind: "script" | "node") {
    const head = this.state.commits[this.state.commits.length - 1]?.project;
    const { project: current } = this.state;
    if (kind === "node") {
      const was = head && locateNode(head, id)?.node;
      if (!was || !locateNode(current, id)) return;
      const project = this.updateRoot(id, (node) => ({
        ...node,
        name: was.name,
        props: was.props,
      }));
      return this.replaceProject(project, `Discarded changes to ${was.name}`);
    }
    const was = head && findScript(head, id);
    this.restoreScript(id, was?.node.id, was?.script);
  }

  /** Puts a script file back as `was` had it (on `ownerId`'s node), or removes it when there was none. */
  restoreScript(id: string, ownerId: string | undefined, was: NodeScript | undefined) {
    const { project: current } = this.state;
    const now = findFile(current, id);
    if (!now && !was) return;
    let project: Project;
    if (!was) project = removeFile(current, id);
    else if (now)
      project = {
        ...current,
        files: current.files!.map((f) => (f.id === id ? { ...f, ...was } : f)),
      };
    else {
      const added = { ...current, files: [...(current.files ?? []), was] };
      project =
        ownerId && locateNode(added, ownerId)
          ? updateNodeIn(added, ownerId, (n) => attachScript(n, id))
          : added;
    }
    this.replaceProject(project, `Discarded changes to ${(was ?? now!).name}.ts`);
  }

  discardChanges() {
    const head = this.state.commits[this.state.commits.length - 1];
    if (head) this.replaceProject(head.project, "Discarded changes");
  }

  makeFunction(scriptId: string, at?: { x: number; y: number }) {
    const script = findScript(this.state.project, scriptId)?.script;
    if (!script) return;
    const program = saveFunction(script.program, {
      name: freshFunctionName(script.program),
      params: [],
      returns: { kind: "void" },
      from: [],
    });
    const fn = program.functions[program.functions.length - 1]!;
    const layout = at ? { ...script.layout, [fn.id]: at } : script.layout;
    this.rewriteScript(scriptId, program, layout);
    this.reveal(scriptId, fn.id);
  }

  makeVariable(scriptId: string, at?: { x: number; y: number }) {
    const script = findScript(this.state.project, scriptId)?.script;
    if (!script) return;
    const program = saveVariable(script.program, {
      name: freshVariableName(script.program),
      type: types.number,
    });
    const made = program.globals[program.globals.length - 1]!;
    const layout = at ? { ...script.layout, [made.id]: { x: at.x, y: at.y } } : script.layout;
    this.rewriteScript(scriptId, program, layout);
    this.reveal(scriptId, made.id, { rename: true });
  }

  /** Fixes "There's no variable called…": makes it, and goes to it. */
  createMissingVariable(scriptId: string, nodeId: string, name: string, kind: NewVariable) {
    const script = findScript(this.state.project, scriptId)?.script;
    const analysis = this.state.analyses[scriptId];
    if (!script || !analysis) return;
    const type = missingType(script.program, name, this.scene(scriptId));
    const above = analysis.statementOf.get(nodeId);
    const made = createMissingVariable(script.program, name, kind, type, above);
    if (!made) return;
    this.rewriteScript(scriptId, made.program);
    return made.id;
  }

  /** With `saved`, opens that instead of what this browser has. */
  openWorkspace(
    workspace: string,
    starter: () => Project,
    owner: WorkspaceOwner | null = null,
    saved?: Project,
  ) {
    this.starter = starter;
    if (owner?.extension !== this.state.owner?.extension || owner?.id !== this.state.owner?.id)
      this.set({ owner });
    if (workspace === this.state.workspace) return;
    this.saver.flush();
    this.timelineSaver.flush();
    this.dirty = false;
    this.lastSave = { ok: true, at: null };
    this.history.clear();
    emit(this.historyResets);
    const project = migrateProject(saved ?? load(projectKey(workspace), starter));
    recordOpened(workspace, project, findEntry(workspace));
    const timeline = loadTimeline(workspace);
    const commits = loadCommits(workspace);
    void pruneAssets(workspace, [
      project,
      ...timeline.map((e) => e.project),
      ...commits.map((c) => c.project),
    ]);
    this.nextTimelineId = Math.max(0, ...timeline.map((e) => e.id)) + 1;
    const scene = mainScene(project);
    const analyses = analyzeAll(project);
    this.set({
      workspace,
      timeline,
      commits,
      project: keepLayouts(project, project, analyses),
      sceneId: scene?.id ?? "",
      selectedId: scene?.root?.id ?? "",
      inspecting: "node",
      analyses,
      output: [],
      selectedBlock: null,
      dialog: null,
      live: null,
      clones: [],
      view: null,
      playingTree: null,
      reloads: this.bumpedReloads(project),
    });
  }

  /** Back to the starter, or to `replacement` (a lesson's solution); either can be undone. */
  startOver(replacement?: Project, label = "Started over") {
    const project = migrateProject(replacement ?? this.starter());
    const scene = mainScene(project);
    this.setProject(
      project,
      {
        sceneId: scene?.id ?? "",
        selectedId: scene?.root?.id ?? "",
        inspecting: "node",
        analyses: analyzeAll(project),
        selectedBlock: null,
        reloads: this.bumpedReloads(project),
      },
      label,
    );
  }

  private bumpedReloads(project: Project) {
    const ids = new Set([
      ...Object.keys(this.state.reloads),
      ...allScripts(project).map(({ script }) => script.id),
    ]);
    return Object.fromEntries([...ids].map((id) => [id, (this.state.reloads[id] ?? 0) + 1]));
  }

  subscribe = (listener: Listener) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private set(patch: Partial<StudioState>) {
    const { state } = this;
    if (state.running && patch.sceneId !== undefined) {
      // Picking what's already shown changes nothing; the playing scene follows play again; any
      // other scene is a deliberate pick.
      if (patch.sceneId === shownSceneId(state)) {
        const { sceneId: _shown, ...rest } = patch;
        patch = rest;
      } else patch = { ...patch, followPlay: patch.sceneId === state.playingScene };
    }
    this.state = { ...state, ...patch };
    emit(this.listeners);
  }

  /** The script whose blocks are being made from its typed text. */
  private typing: string | undefined;

  private setProject(
    next: Project,
    patch: Partial<StudioState> = {},
    label?: string,
    restoredFrom?: TimelineEntry["restoredFrom"],
  ) {
    const before = this.state.project;
    const project = keepLayouts(
      before,
      syncInstances(next),
      patch.analyses ?? this.state.analyses,
      this.typing,
    );
    if (label) {
      this.record(label, project, restoredFrom);
      this.pushHistory(before, project, label);
    }
    this.set({ project, ...patch });
    this.dirty = true;
    // The unsaved mark shows on the first change, not when browser storage catches up.
    const entry = findEntry(this.state.workspace);
    if (entry && !entry.unsaved) {
      if (!sameCode(before, next)) updateEntry(this.state.workspace, { unsaved: true });
      else if (!entry.moved) updateEntry(this.state.workspace, { moved: true });
    }
    this.saver.maybeExecute(this.state.workspace, project);
    emit(this.changeListeners);
    if (label) emit(this.editListeners);
  }

  /** The account has the open lesson as it is now, so what's kept on this device goes. */
  sentToAccount() {
    this.saver.cancel();
    this.dirty = false;
    this.lastSave = { ok: true, at: Date.now() };
    localStorage.removeItem(projectKey(this.state.workspace));
  }

  /** Puts another version on the Timeline, before the one that's open. */
  noteVersion(project: Project, label: string) {
    this.record(label, migrateProject(project));
    this.record("This version", this.state.project);
    this.set({});
  }

  flushSave() {
    this.saver.flush();
    this.timelineSaver.flush();
  }

  /** Stores the project in the browser and adds the save to the Timeline; `markSaved` says it's saved. */
  saveNow(): SaveResult {
    const { project, timeline } = this.state;
    this.dirty = true;
    this.saver.maybeExecute(this.state.workspace, project);
    this.saver.flush();
    const last = timeline[timeline.length - 1];
    if (!(last?.label === "Saved" && sameProject(last.project, project)))
      this.record("Saved", project);
    return this.lastSave;
  }

  /** Applies `update` to the node with this id, in whichever scene holds it. */
  private updateRoot(id: string, update: Parameters<typeof updateNode>[2]) {
    return updateNodeIn(this.state.project, id, update);
  }

  private changeTree(
    sceneId: string,
    root: SceneNode | null,
    label: string,
    patch: Partial<StudioState> = {},
    from: Project = this.state.project,
  ) {
    const project = keepOwnEvents(
      this.state.project,
      updateScene(from, sceneId, (s) => ({ ...s, root })),
    );
    this.setProject(
      project,
      {
        analyses: analyzeAll(project, this.state.analyses),
        reloads: this.bumpedReloads(project),
        ...patch,
      },
      label,
    );
  }

  /** Every script sees every scene's name, so a change to the list is checked again everywhere. */
  private changeScenes(project: Project, label: string, patch: Partial<StudioState> = {}) {
    this.setProject(
      project,
      {
        analyses: analyzeAll(project, this.state.analyses),
        reloads: this.bumpedReloads(project),
        ...patch,
      },
      label,
    );
  }

  /** The page or scene being edited. */
  currentScene(): Scene | undefined {
    return editedScene(this.state);
  }

  /** `project` is what was written; without a file, browser storage is where it lives. */
  markSaved(file: string | undefined, project = this.state.project) {
    this.markEntry(file, project);
    recordSaved(this.state.workspace, project);
    this.set({ savedAt: Date.now() });
  }

  // Edits made while the file was being written still need a save.
  private markEntry(file: string | undefined, written: Project) {
    const { workspace, project } = this.state;
    // A file opened and not edited yet hasn't had its placed copies brought up to date.
    const held = written === project ? project : syncInstances(written);
    updateEntry(workspace, {
      ...(file && { file }),
      unsaved: !sameCode(held, project),
      moved: !sameProject(held, project),
    });
  }

  /** `written` is the project as the file now holds it: the saved one with one script updated. */
  markFileSaved(file: string | undefined, scriptId: string, written: Project) {
    if (sameProject(written, this.state.project)) return this.markSaved(file, written);
    this.markEntry(file, written);
    recordSaved(this.state.workspace, written, scriptId);
    this.set({ savedAt: Date.now() });
  }

  /** The project's id for its cloud variables, made the first time it's asked for. */
  projectId(): string {
    const { project } = this.state;
    if (project.id) return project.id;
    const id = newId();
    const { workspace } = this.state;
    const entry = findEntry(workspace);
    this.setProject({ ...project, id });
    adoptProjectId(workspace, id);
    // A file doesn't have the id until its next save.
    if (entry && !entry.file && !entry.path)
      updateEntry(workspace, { unsaved: !!entry.unsaved, moved: !!entry.moved });
    return id;
  }

  /** Gives the open project a new id and name, because the one in Sprocket Cloud went another way. */
  splitFromCloud(): Project {
    const next = apartFromCloud(this.state.project);
    this.setProject(next);
    adoptProjectId(this.state.workspace, next.id!);
    this.flushSave();
    return this.state.project;
  }

  /** What the Export dialog is set to, which isn't an edit to undo. */
  setExportChoices(choices: ExportChoices) {
    const { project } = this.state;
    if (!sameJson(project.export, choices)) this.setProject({ ...project, export: choices });
  }

  /** The studio settings the project has of its own. */
  setStudioSettings(studio: Record<string, unknown>) {
    if (sameJson(this.state.project.studio ?? {}, studio)) return;
    this.remember("studio");
    const { studio: _, ...rest } = this.state.project;
    this.setProject(Object.keys(studio).length ? { ...rest, studio } : rest);
  }

  /** The app ID for Sign in with Sprocket, or nothing to take it away. */
  setAppId(app: string) {
    const project = this.projectId();
    if ((appIdOf(this.state.project) ?? "") === app) return;
    this.remember("signIn");
    const { signIn: _, ...rest } = this.state.project;
    this.setProject(app ? { ...rest, signIn: { app, project } } : rest);
  }

  renameProject(name: string) {
    const trimmed = name.trim();
    if (!trimmed || trimmed === this.state.project.name) return;
    this.setProject(
      { ...this.state.project, name: trimmed },
      {},
      `Renamed the project to ${trimmed}`,
    );
  }

  setActiveScript(id: string) {
    const ref = findScript(this.state.project, id);
    // A base's or file's script keeps the scene; its stand-in is inspected instead of a node.
    if (ref && (ref.base || isFileId(ref.node.id)))
      this.set({ activeScript: id, selectedId: ref.node.id, inspecting: "node" });
    else if (ref)
      this.set({
        activeScript: id,
        sceneId: ref.scene.id,
        selectedId: ref.node.id,
        inspecting: "node",
      });
  }

  select(id: string) {
    const scene = sceneOfNode(this.state.project, id);
    const picks = this.state.picks + 1;
    if (scene) this.set({ selectedId: id, sceneId: scene.id, inspecting: "node", picks });
    else if (spawnedNode(this.state, id)) this.set({ selectedId: id, inspecting: "node", picks });
  }

  deselect() {
    const { selectedId, picks } = this.state;
    if (selectedId) this.set({ selectedId: "", inspecting: "node", picks: picks + 1 });
  }

  /** Gives an empty project its first scene; a main file stays main. */
  makeProject() {
    const scene = createScene(projectSceneWord(this.state.project, { capital: true }));
    const project: Project = {
      ...this.state.project,
      scenes: [scene, ...this.state.project.scenes],
      main: mainFile(this.state.project)?.id ?? scene.id,
      settings: settingsOf(PROJECT_SETTINGS, {}),
    };
    this.changeScenes(project, `Added ${scene.name}`, {
      sceneId: scene.id,
      selectedId: scene.root?.id ?? "",
      inspecting: "node",
    });
  }

  /** Opens a page or scene in the Scene panel and the Game. */
  editScene(id: string, inspect = false) {
    const scene = findScene(this.state.project, id);
    if (!scene) return;
    const keep =
      scene.id === shownSceneId(this.state) && findNode(scene.root, this.state.selectedId);
    this.set({
      sceneId: scene.id,
      selectedId: keep ? this.state.selectedId : (scene.root?.id ?? ""),
      inspectedScene: undefined,
      picks: this.state.picks + 1,
      inspecting: inspect
        ? "scene"
        : this.state.inspecting === "project"
          ? "node"
          : this.state.inspecting,
    });
  }

  /** Shows a scene's settings without opening it. */
  inspectScene(id: string) {
    if (findScene(this.state.project, id)) this.set({ inspecting: "scene", inspectedScene: id });
  }

  // The Inspector shows what's selected, so these take the selection off the node.
  inspectProject() {
    this.set({ inspecting: "project", selectedId: "" });
  }

  inspectStyle(id: string) {
    if (findStyle(this.state.project, id))
      this.set({ inspecting: "style", inspectedStyle: id, selectedId: "" });
  }

  /** A new style in Styles (or `folder`); with a node, it's attached to it and takes its own style props. */
  addStyle(options: { folder?: string; fromNode?: string; name?: string } = {}) {
    const { project: before } = this.state;
    const node = options.fromNode ? locateNode(before, options.fromNode)?.node : undefined;
    const own = node ? ownStyleProps(node) : {};
    const [added, style] = addStyleFile(before, {
      name: options.name ?? node?.name ?? "Style",
      props: own,
      ...(options.folder !== undefined &&
        findFolder(before, options.folder) && { folder: options.folder }),
    });
    const project = node
      ? updateNodeIn(added, node.id, (n) => {
          const props = { ...n.props };
          for (const name of Object.keys(own)) delete props[name];
          return attachStyle({ ...n, props }, style.id);
        })
      : added;
    this.setProject(
      project,
      {},
      node ? `Made ${style.name} from ${node.name}` : `Added ${style.name}`,
    );
    return style.id;
  }

  renameStyle(id: string, name: string) {
    const { project } = this.state;
    const style = findStyle(project, id);
    const trimmed = name.trim();
    if (!style || style.name === trimmed || styleNameProblem(project, id, trimmed)) return;
    this.setProject(
      updateStyle(project, id, (s) => ({ ...s, name: trimmed })),
      {},
      `Renamed ${style.name} to ${trimmed}`,
    );
  }

  deleteStyle(id: string) {
    const style = findStyle(this.state.project, id);
    if (!style) return;
    this.setProject(removeStyleFile(this.state.project, id), {}, `Deleted ${style.name}`);
  }

  /** Sets a style's prop; `undefined` takes it out of the style. */
  setStyleProp(id: string, name: string, value: PropValue | undefined) {
    const style = findStyle(this.state.project, id);
    if (!style) return;
    this.remember(`style:${id}:${name}`);
    this.setProject(
      updateStyle(this.state.project, id, (s) => {
        const { [name]: _, ...rest } = s.props;
        return { ...s, props: value === undefined ? rest : { ...rest, [name]: value } };
      }),
      {},
      value === undefined
        ? `Removed ${name} from ${style.name}`
        : `Changed ${name} of ${style.name}`,
    );
  }

  setStyleTypes(id: string, types: NodeClassName[]) {
    const style = findStyle(this.state.project, id);
    if (!style) return;
    this.setProject(
      updateStyle(this.state.project, id, (s) => {
        const { types: _, ...rest } = s;
        return types.length ? { ...rest, types } : rest;
      }),
      {},
      `Changed what ${style.name} styles`,
    );
  }

  attachStyle(nodeId: string, styleId: string) {
    const node = locateNode(this.state.project, nodeId)?.node;
    const style = findStyle(this.state.project, styleId);
    if (!node || !style || node.styles?.includes(styleId)) return;
    this.setProject(
      this.updateRoot(nodeId, (n) => attachStyle(n, styleId)),
      {},
      `Added ${style.name} to ${node.name}`,
    );
  }

  detachStyle(nodeId: string, styleId: string) {
    const node = locateNode(this.state.project, nodeId)?.node;
    const style = findStyle(this.state.project, styleId);
    if (!node || !style) return;
    this.setProject(
      this.updateRoot(nodeId, (n) => detachStyle(n, styleId)),
      {},
      `Removed ${style.name} from ${node.name}`,
    );
  }

  moveStyleOn(nodeId: string, from: number, to: number) {
    const node = locateNode(this.state.project, nodeId)?.node;
    const ids = node?.styles;
    if (!node || !ids?.[from] || to < 0 || to >= ids.length || from === to) return;
    const next = [...ids];
    next.splice(to, 0, ...next.splice(from, 1));
    this.setProject(
      this.updateRoot(nodeId, (n) => ({ ...n, styles: next })),
      {},
      `Moved a style on ${node.name}`,
    );
  }

  /** Takes a prop off the node itself, so its styles (or the default) show again. */
  unsetProp(id: string, name: string) {
    const node = locateNode(this.state.project, id)?.node;
    if (!node || !(name in node.props)) return;
    this.setProject(
      this.updateRoot(id, (n) => {
        const { [name]: _, ...props } = n.props;
        return {
          ...n,
          props,
          ...(n.overrides && { overrides: n.overrides.filter((o) => o !== name) }),
        };
      }),
      {},
      `Reset ${name} of ${node.name}`,
    );
  }

  addScene(name?: string) {
    const { project } = this.state;
    const scene = createScene(
      uniqueSceneName(project, name ?? projectSceneWord(project, { capital: true })),
    );
    const next = { ...project, scenes: [...project.scenes, scene] };
    this.changeScenes(next, `Added ${scene.name}`, {
      sceneId: scene.id,
      selectedId: scene.root?.id ?? "",
      inspecting: "scene",
      inspectedScene: undefined,
    });
    return scene.id;
  }

  /** A new subpage or subscene of `ownerId`, after its others, shown by the owner's Subpages or Subscenes node. */
  addSubscene(ownerId: string) {
    const { project } = this.state;
    const owner = findScene(project, ownerId);
    if (!owner || owner.parent) return;
    const word = sceneWord(sceneKind(owner), { capital: true, sub: true });
    const scene = { ...createScene(uniqueSceneName(project, word)), parent: owner.id };
    const last = project.scenes.findLastIndex((s) => s.id === owner.id || s.parent === owner.id);
    const scenes = project.scenes.toSpliced(last + 1, 0, scene);
    this.changeScenes({ ...project, scenes }, `Added ${scene.name}`, {
      sceneId: scene.id,
      selectedId: "",
      inspecting: "scene",
      inspectedScene: undefined,
    });
    return scene.id;
  }

  renameScene(id: string, name: string) {
    const { project } = this.state;
    const scene = findScene(project, id);
    const trimmed = name.trim();
    if (!scene) return;
    const next = renameSceneIn(project, id, trimmed);
    if (next !== project) this.changeScenes(next, `Renamed ${scene.name} to ${trimmed}`);
  }

  duplicateScene(id: string) {
    const scene = findScene(this.state.project, id);
    if (!scene) return;
    const [project, folder] =
      id === QUESTION_SCENE && !scene.folder
        ? withPrefabsFolder(this.state.project)
        : [this.state.project, scene.folder];
    const copy: Scene = {
      ...scene,
      ...(folder && { folder }),
      id: newId(),
      name: uniqueSceneName(project, scene.name.replace(/\d+$/, "") || scene.name),
      root: scene.root && copyTree(scene.root),
      settings: { ...scene.settings },
    };
    const at = project.scenes.findIndex((s) => s.id === id) + 1 || project.scenes.length;
    const scenes = project.scenes.toSpliced(at, 0, copy);
    this.changeScenes({ ...project, scenes }, `Duplicated ${scene.name}`, {
      sceneId: copy.id,
      selectedId: copy.root?.id ?? "",
    });
    return copy.id;
  }

  deleteScene(id: string) {
    const { project } = this.state;
    const scene = findScene(project, id);
    if (!scene) return;
    const scenes = project.scenes.filter((s) => s.id !== id);
    const next: Project = {
      ...project,
      scenes,
      main: project.main === id ? undefined : project.main,
    };
    const shown = this.state.sceneId === id ? mainScene(next) : findScene(next, this.state.sceneId);
    this.changeScenes(next, `Deleted ${scene.name}`, {
      sceneId: shown?.id ?? "",
      selectedId: this.state.sceneId === id ? (shown?.root?.id ?? "") : this.state.selectedId,
      inspecting:
        this.state.inspecting === "scene" && this.state.sceneId === id
          ? "node"
          : this.state.inspecting,
    });
  }

  /** Takes the project's copy of the question prefab out, so `ask` and `confirm` use the built-in one. */
  restoreQuestion() {
    const { project, selectedId } = this.state;
    const scene = project.scenes.find((s) => s.id === QUESTION_SCENE);
    if (!scene) return;
    const next = { ...project, scenes: project.scenes.filter((s) => s !== scene) };
    const builtIn = findScene(next, QUESTION_SCENE)!.root;
    const lost = findNode(scene.root, selectedId) && !findNode(builtIn, selectedId);
    this.changeScenes(
      next,
      `Restored ${scene.name}`,
      lost ? { selectedId: builtIn?.id ?? "" } : {},
    );
  }

  addAssets(assets: Asset[]) {
    if (!assets.length) return;
    const { project } = this.state;
    const label =
      assets.length === 1 ? `Added ${assets[0]!.name}` : `Added ${assets.length} images`;
    this.setProject({ ...project, assets: [...assetsOf(project), ...assets] }, {}, label);
  }

  /** Frames cut from a sheet, already in storage, land in one edit with their folder and Animation. */
  cutSheet(cut: CutFrames) {
    if (!cut.frames.length) return;
    this.remember();
    this.setProject(withCutFrames(this.state.project, cut), {}, `Cut ${cut.name} into frames`);
  }

  renameAsset(id: string, name: string) {
    const { project } = this.state;
    const asset = assetsOf(project).find((a) => a.id === id);
    const trimmed = name.trim();
    if (!asset || !trimmed || asset.name === trimmed) return;
    const assets = assetsOf(project).map((a) => (a.id === id ? { ...a, name: trimmed } : a));
    this.setProject({ ...project, assets }, {}, `Renamed ${asset.name} to ${trimmed}`);
  }

  /** An edited picture under a new id (old versions stay in the Timeline), with everything that showed it following. */
  replaceImage(id: string, next: Asset) {
    const { project } = this.state;
    const asset = assetsOf(project).find((a) => a.id === id);
    if (!asset) return;
    const replaced: Asset = { ...next, ...(asset.folder && { folder: asset.folder }) };
    this.remember();
    this.changeScenes(
      {
        ...project,
        assets: assetsOf(project).map((a) => (a.id === id ? replaced : a)),
        scenes: project.scenes.map((s) =>
          s.root ? { ...s, root: replaceAssetRefs(s.root, id, next.id) } : s,
        ),
      },
      `Edited ${asset.name}`,
    );
  }

  /** Sprites that showed it show nothing. Its bytes stay until nothing points at them. */
  deleteAsset(id: string) {
    const { project } = this.state;
    const asset = assetsOf(project).find((a) => a.id === id);
    if (!asset) return;
    const next: Project = {
      ...project,
      assets: assetsOf(project).filter((a) => a.id !== id),
      scenes: project.scenes.map((s) => (s.root ? { ...s, root: clearAssetRefs(s.root, id) } : s)),
    };
    this.changeScenes(next, `Deleted ${asset.name}`);
  }

  /** Makes a folder in Assets and returns its id. */
  addFolder(parent?: string) {
    const { project } = this.state;
    const folder: Folder = {
      id: newId(),
      name: freeFolderName(project, parent),
      ...(parent !== undefined && findFolder(project, parent) && { parent }),
    };
    this.setProject(
      { ...project, folders: [...foldersOf(project), folder] },
      {},
      `Added ${folder.name}`,
    );
    return folder.id;
  }

  renameFolder(id: string, name: string) {
    const { project } = this.state;
    const folder = findFolder(project, id);
    const trimmed = name.trim();
    if (!folder || folder.name === trimmed) return;
    if (folderNameProblem(project, id, folder.parent, trimmed)) return;
    const folders = foldersOf(project).map((f) => (f.id === id ? { ...f, name: trimmed } : f));
    this.setProject({ ...project, folders }, {}, `Renamed ${folder.name} to ${trimmed}`);
  }

  /** What was inside moves up a level; nothing is deleted with it. */
  deleteFolder(id: string) {
    const { project } = this.state;
    const folder = findFolder(project, id);
    if (!folder) return;
    this.setProject(removeFolder(project, id), {}, `Deleted ${folder.name}`);
  }

  moveToFolder(id: string, drop: Drop, name: string) {
    const { project } = this.state;
    const next = moveItem(project, id, drop);
    if (next === project) return;
    this.setProject(next, {}, `Moved ${name}`);
  }

  moveScene(id: string, by: -1 | 1, { inFolder = false } = {}) {
    const { project } = this.state;
    const from = project.scenes.findIndex((s) => s.id === id);
    const to = sceneMoveTarget(project, id, by, inFolder);
    if (to < 0) return;
    const scenes = [...project.scenes];
    scenes.splice(to, 0, ...scenes.splice(from, 1));
    this.setProject({ ...project, scenes }, {}, `Moved ${project.scenes[from]!.name}`);
  }

  setMainScene(id: string) {
    const { project } = this.state;
    const scene = findScene(project, id);
    if (!scene || isPrefab(project, scene) || isMainScene(project, id)) return;
    this.setProject(
      { ...project, main: id },
      {},
      `Made ${scene.name} the main ${sceneWord(sceneKind(scene))}`,
    );
  }

  /** Moves a scene into the Prefabs folder, or out to the top level. Returns why it can't. */
  setPrefab(id: string, on: boolean): string | undefined {
    const { project } = this.state;
    const scene = findScene(project, id);
    if (!scene || id === QUESTION_SCENE || isPrefab(project, scene) === on) return;
    const problem = on ? prefabProblem(project, id) : undefined;
    if (problem) return problem;
    const [withFolder, folder] = withPrefabsFolder(project);
    const next = updateScene(withFolder, id, (s) => {
      const { folder: _, ...rest } = s;
      return on ? { ...rest, folder } : rest;
    });
    this.changeScenes(
      next,
      on
        ? `Made ${scene.name} a ${projectPrefabWord(project)}`
        : `Moved ${scene.name} out of ${projectPrefabWord(project, { plural: true, capital: true })}`,
    );
  }

  /** Like Godot's Save Branch as Scene: the node becomes a prefab, and a placed copy of it takes its place. */
  saveAsPrefab(nodeId: string) {
    const holder = sceneOfNode(this.state.project, nodeId);
    if (!holder) return;
    const [project, folder] = withPrefabsFolder(withOwnScene(this.state.project, holder.id));
    const found = locateNode(project, nodeId);
    if (!found || found.node.instance) return;
    const { scene, node } = found;
    const root = scene.root!;
    const parent = findParent(root, nodeId);
    if (!parent) return;
    const prefab: Scene = {
      ...createScene(uniqueSceneName(project, node.name)),
      root: node,
      folder,
    };
    const placed: SceneNode = {
      id: newId(),
      type: node.type,
      name: node.name,
      props: { ...node.props },
      instance: prefab.id,
      overrides: ["x", "y"],
      children: [],
    };
    const nextRoot = updateNode(root, parent.id, (p) => ({
      ...p,
      children: p.children.map((c) => (c.id === nodeId ? placed : c)),
    }));
    const at = project.scenes.findIndex((s) => s.id === scene.id) + 1;
    const scenes = project.scenes.map((s) => (s.id === scene.id ? { ...s, root: nextRoot } : s));
    scenes.splice(at, 0, prefab);
    this.changeScenes(
      { ...project, scenes },
      `Saved ${node.name} as a ${projectPrefabWord(project)}`,
      {
        selectedId: placed.id,
        inspecting: "node",
      },
    );
    return prefab.id;
  }

  /** A new prefab holding a copy of the tree, like one added from the Backpack. */
  addPrefab(
    draft: DraftNode,
    name = draft.name,
    scripts: ScriptFile[] = [],
    styles: StyleFile[] = [],
  ) {
    const scripted = bringScripts(this.state.project, draft, scripts);
    const brought = bringStyles(scripted.project, scripted.tree, styles);
    const [project, folder] = withPrefabsFolder(brought.project);
    const scene: Scene = {
      ...createScene(uniqueSceneName(project, name)),
      root: copyNode(null, brought.tree),
      folder,
    };
    this.changeScenes(
      { ...project, scenes: [...project.scenes, scene] },
      `Added ${scene.name} to ${projectPrefabWord(project, { plural: true, capital: true })}`,
    );
    return scene.id;
  }

  setSceneSetting(id: string, name: string, value: PropValue) {
    const scene = findScene(this.state.project, id);
    if (!scene) return;
    this.remember(`scene:${id}:${name}`);
    this.setProject(
      updateScene(this.state.project, id, (s) => ({
        ...s,
        settings: { ...s.settings, [name]: value },
      })),
      {},
      `Changed ${name} of ${scene.name}`,
    );
  }

  setProjectSetting(name: string, value: PropValue) {
    let { project } = this.state;
    const before = projectLayers(project.settings);
    const renamed =
      name === "layers" && Array.isArray(value) ? renamedLayer(before, value) : undefined;
    if (renamed) {
      project = renameLayer(project, ...renamed);
      value = layersAfterRename(before, value as string[]);
    }
    if (name === "collisionLayers" && Array.isArray(value)) {
      const had = collisionLayers(project.settings);
      const moved = renamedLayer(had, value);
      if (moved) {
        project = renameCollisionLayer(project, ...moved);
        value = layersAfterRename(had, value as string[]);
      }
    }
    if (name === "buses" && Array.isArray(value))
      ({ project, buses: value } = editBuses(project, projectBuses(project.settings), value));
    this.remember(`project:${name}`);
    const next = { ...project, settings: { ...project.settings, [name]: value } };
    this.setProject(
      next,
      name === "buses" && project !== this.state.project ? this.scriptsChanged(next) : {},
      `Changed ${name} of the project`,
    );
  }

  /** One undoable change to the whole project, like Replace All in Search. */
  editProject(label: string, update: (project: Project) => Project) {
    const { project } = this.state;
    const next = update(project);
    if (next === project) return;
    this.remember();
    this.changeScenes(next, label);
  }

  // With afterId, the node goes right below that one, next to it; the root still takes it as a child.
  addNode(
    parentId: string | null,
    type: NodeType,
    afterId?: string,
    props?: Record<string, PropValue>,
  ) {
    const { project } = this.state;
    if (afterId) parentId = afterId;
    const scene = (parentId ? sceneOfNode(project, parentId) : undefined) ?? this.currentScene();
    if (!scene) return;
    const root = scene.root;
    const node = createNode(type, uniqueName(root, type));
    if (!root) {
      if (!canPlace(null, type)) return;
      this.changeTree(scene.id, node, `Added ${node.name}`, {
        sceneId: scene.id,
        selectedId: node.id,
        inspecting: "node",
      });
      return node.id;
    }
    let parent = findNode(root, parentId ?? root.id) ?? root;
    let after = afterId && afterId !== root.id ? afterId : undefined;
    if (after) parent = findParent(root, after) ?? root;
    // Adding "inside" a leaf adds next to it instead.
    else if (!nodeSpec(parent.type).canHaveChildren) {
      after = parent.id;
      parent = findParent(root, parent.id) ?? root;
    }
    if (isA(type, "Node2D")) Object.assign(node.props, startIn(root, parent));
    Object.assign(node.props, props);
    const next = updateNode(root, parent.id, (p) => {
      const at = after ? p.children.findIndex((c) => c.id === after) + 1 : 0;
      const children = [...p.children];
      children.splice(at > 0 ? at : children.length, 0, node);
      return { ...p, children };
    });
    this.changeTree(scene.id, next, `Added ${node.name}`, {
      sceneId: scene.id,
      selectedId: node.id,
      inspecting: "node",
    });
    return node.id;
  }

  /** Where a game node sits in the middle of the screen, or of its parent. */
  centerOf(id: string) {
    const found = locateNode(this.state.project, id);
    const root = found?.scene.root;
    if (!found || !root) return { x: 0, y: 0 };
    return centerIn(this.state.project, root, findParent(root, id) ?? root);
  }

  renameNode(id: string, name: string) {
    const trimmed = name.trim();
    const found = locateNode(this.state.project, id);
    if (!found || found.node.name === trimmed) return;
    const { scene, node } = found;
    if (nameProblem(scene.root, id, trimmed)) return;
    const next = renameInTree(this.state.project, scene.id, id, trimmed);
    this.setProject(next, this.scriptsChanged(next), `Renamed ${node.name} to ${trimmed}`);
  }

  /** Renames a variable, function, or node, and every use of it in the project's scripts. */
  renameSymbol(target: SymbolTarget, name: string) {
    if (target.kind === "node") return this.renameNode(target.id, name);
    const to = tidyName(name);
    const { project } = this.state;
    const from = symbolName(project, target);
    if (from === undefined || !NAME.test(to) || isTaken(project, target, to)) return;
    const next = renameSymbol(project, target, to);
    if (next !== project)
      this.setProject(next, this.scriptsChanged(next), `Renamed ${from} to ${to}`);
  }

  setPickable(id: string, on: boolean) {
    const node = locateNode(this.state.project, id)?.node;
    if (!node || !node.unpickable === on) return;
    this.setProject(
      this.updateRoot(id, (n) => {
        const { unpickable: _, ...rest } = n;
        return on ? rest : { ...rest, unpickable: true as const };
      }),
      {},
      on ? `Made ${node.name} pickable` : `Made ${node.name} unpickable`,
    );
  }

  setNodePublic(id: string, on: boolean) {
    const node = locateNode(this.state.project, id)?.node;
    if (!node || !!node.public === on) return;
    const next = this.updateRoot(id, (n) => {
      const { public: _, ...rest } = n;
      return on ? { ...rest, public: true as const } : rest;
    });
    this.setProject(
      next,
      this.scriptsChanged(next),
      on ? `Made ${node.name} public` : `Made ${node.name} private`,
    );
  }

  /** Makes the node a script can't see public: the one it means by this name. */
  makeNodePublic(scriptId: string, name: string) {
    for (const { root } of sceneChain(
      this.state.project,
      findScript(this.state.project, scriptId)?.scene,
    )) {
      const node = allNodes(root).find((n) => n.name === name && !n.public);
      if (node) return this.setNodePublic(node.id, true);
    }
  }

  deleteNode(id: string) {
    const found = locateNode(this.state.project, id);
    if (!found) return;
    const { scene, node } = found;
    const root = scene.root!;
    const parent = findParent(root, id);
    this.changeTree(
      scene.id,
      id === root.id ? null : removeNode(root, id),
      `Deleted ${node.name}`,
      {
        selectedId: id === root.id ? "" : (parent?.id ?? root.id),
      },
    );
  }

  /** Deletes several nodes of one scene as one undoable step; the root only goes alone. */
  deleteNodes(ids: string[]) {
    const first = ids[0] ? locateNode(this.state.project, ids[0]) : undefined;
    if (!first) return;
    if (ids.length < 2) return this.deleteNode(first.node.id);
    const root = first.scene.root!;
    const gone = new Set(ids.filter((id) => id !== root.id && findNode(root, id)));
    if (!gone.size) return;
    let next = root;
    for (const id of gone) next = removeNode(next, id);
    let keep = root.id;
    for (let p = findParent(root, first.node.id); p; p = findParent(root, p.id)) {
      if (!gone.has(p.id)) {
        keep = p.id;
        break;
      }
    }
    this.changeTree(first.scene.id, next, `Deleted ${gone.size} nodes`, { selectedId: keep });
  }

  /** Duplicates several nodes of one scene as one undoable step; returns the copies' ids. */
  duplicateNodes(ids: string[]) {
    const first = ids[0] ? locateNode(this.state.project, ids[0]) : undefined;
    if (!first) return [];
    const { scene } = first;
    let { project } = this.state;
    let root = scene.root!;
    const top = ids.filter(
      (id) => !ids.some((o) => o !== id && findNode(findNode(root, o) ?? root, id)),
    );
    const copies: string[] = [];
    for (const id of top) {
      const node = findNode(root, id);
      const parent = findParent(root, id);
      if (!node || !parent) continue;
      const made = copyWithScripts(project, root, node);
      const { copy } = made;
      project = made.project;
      const at = parent.children.findIndex((c) => c.id === id) + 1;
      root = updateNode(root, parent.id, (p) => ({
        ...p,
        children: [...p.children.slice(0, at), copy, ...p.children.slice(at)],
      }));
      copies.push(copy.id);
    }
    if (!copies.length) return [];
    const selection = { selectedId: copies.at(-1)! };
    this.changeTree(scene.id, root, `Duplicated ${copies.length} nodes`, selection, project);
    return copies;
  }

  duplicateNode(id: string) {
    const found = locateNode(this.state.project, id);
    if (!found) return;
    const { scene, node } = found;
    const root = scene.root!;
    const parent = findParent(root, id);
    if (!parent) return;
    const { project, copy } = copyWithScripts(this.state.project, root, node);
    const at = parent.children.findIndex((c) => c.id === id) + 1;
    const next = updateNode(root, parent.id, (p) => ({
      ...p,
      children: [...p.children.slice(0, at), copy, ...p.children.slice(at)],
    }));
    const selection = { selectedId: copy.id };
    this.changeTree(scene.id, next, `Duplicated ${node.name}`, selection, project);
    return copy.id;
  }

  private copiedNodes: SceneNode[] = [];
  /** Files the copied nodes use, for pasting in another project. */
  private copiedWith: { scripts: ScriptFile[]; styles: StyleFile[] } = { scripts: [], styles: [] };

  get canPasteNodes() {
    return this.copiedNodes.length > 0;
  }

  /** Copies the topmost of these nodes (a child of a copied node comes along with it). */
  copyNodes(ids: string[]) {
    const first = ids[0] ? locateNode(this.state.project, ids[0]) : undefined;
    if (!first) return;
    const root = first.scene.root!;
    const nodes = ids.flatMap((id) => {
      const node = findNode(root, id);
      const inside = ids.some((o) => o !== id && findNode(findNode(root, o) ?? root, id));
      return node && !inside ? [structuredClone(node)] : [];
    });
    if (!nodes.length) return;
    const { project } = this.state;
    this.copiedNodes = nodes;
    this.copiedWith = {
      scripts: nodes.flatMap((n) =>
        [...filesInTree(project, n)].flatMap((id) => findFile(project, id) ?? []),
      ),
      styles: nodes.flatMap((n) => stylesInTree(project, n)),
    };
  }

  cutNodes(ids: string[]) {
    const root = ids[0] ? locateNode(this.state.project, ids[0])?.scene.root : undefined;
    const movable = ids.filter((id) => id !== root?.id);
    if (!movable.length) return;
    this.copyNodes(movable);
    this.deleteNodes(movable);
  }

  /** Pastes inside the target (next to it when it can't hold children), as one undoable step. */
  pasteNodes(targetId?: string) {
    const scene =
      (targetId ? sceneOfNode(this.state.project, targetId) : undefined) ?? this.currentScene();
    if (!scene || !this.copiedNodes.length) return [];
    let { project } = this.state;
    const bring = (node: SceneNode) => {
      const scripted = bringScripts(project, node, this.copiedWith.scripts);
      const brought = bringStyles(scripted.project, scripted.tree, this.copiedWith.styles);
      project = brought.project;
      return brought.tree;
    };
    if (!scene.root) {
      const only = this.copiedNodes.length === 1 ? this.copiedNodes[0]! : undefined;
      if (!only || !canPlace(null, only.type)) return [];
      const made = copyWithScripts(project, null, bring(only));
      const { copy } = made;
      project = made.project;
      const selection = { sceneId: scene.id, selectedId: copy.id };
      this.changeTree(scene.id, copy, `Pasted ${copy.name}`, selection, project);
      if (!locateNode(this.state.project, only.id)) this.copyNodes([copy.id]);
      return [copy.id];
    }
    let root = scene.root;
    let parent = findNode(root, targetId ?? root.id) ?? root;
    let at = parent.children.length;
    if (!nodeSpec(parent.type).canHaveChildren || parent.instance) {
      const leaf = parent;
      parent = findParent(root, leaf.id) ?? root;
      at = parent.children.findIndex((c) => c.id === leaf.id) + 1;
    }
    const copies: SceneNode[] = [];
    for (const node of this.copiedNodes) {
      if (!canPlace(parent, node.type)) continue;
      const tree = bring(node);
      const made = copyWithScripts(project, root, tree);
      const { copy } = made;
      project = made.project;
      root = updateNode(root, parent.id, (p) => {
        const children = [...p.children];
        children.splice(at + copies.length, 0, copy);
        return { ...p, children };
      });
      copies.push(copy);
    }
    if (!copies.length) return [];
    const label = copies.length === 1 ? copies[0]!.name : `${copies.length} nodes`;
    const selection = { sceneId: scene.id, selectedId: copies.at(-1)!.id };
    this.changeTree(scene.id, root, `Pasted ${label}`, selection, project);
    const ids = copies.map((c) => c.id);
    // What was cut is the pasted nodes now, so pasting again copies their scripts too.
    const gone = !this.copiedNodes.some((n) => locateNode(this.state.project, n.id));
    if (gone && copies.length === this.copiedNodes.length) this.copyNodes(ids);
    return ids;
  }

  private copiedFiles: FileClipboard | null = null;

  get canPasteFiles() {
    return !!this.copiedFiles;
  }

  /** Remembers the topmost of these folders, scenes, scripts, pictures and sounds. */
  copyFiles(ids: string[]) {
    const top = topItems(this.state.project, ids);
    if (top.length) this.copiedFiles = { ids: top, cut: false };
  }

  /** Cut moves on Paste, so nothing changes until then. */
  cutFiles(ids: string[]) {
    const top = topItems(this.state.project, ids);
    if (top.length) this.copiedFiles = { ids: top, cut: true };
  }

  /** Pastes into a folder (the top level without one) as one undoable step; returns the pasted items. */
  pasteFiles(folder?: string) {
    const clip = this.copiedFiles;
    if (!clip) return [];
    const { project, workspace } = this.state;
    const pasted = pasteItems(project, clip, folder);
    if (!pasted.ids.length) return [];
    const label =
      pasted.ids.length === 1
        ? `${clip.cut ? "Moved" : "Pasted"} ${itemLabel(pasted.project, pasted.ids[0]!)}`
        : `${clip.cut ? "Moved" : "Pasted"} ${pasted.ids.length} items`;
    this.changeScenes(pasted.project, label);
    if (clip.cut) this.copiedFiles = null;
    if (pasted.bytes.length) void copyAssetBytes(workspace, pasted.bytes);
    return pasted.ids;
  }

  /** Places another scene in a scene, like Godot's instancing: the scene's root shows its tree. */
  placeScene(sourceId: string, parentId?: string, at?: { x: number; y: number }) {
    const { project } = this.state;
    const source = findScene(project, sourceId);
    const scene = (parentId ? sceneOfNode(project, parentId) : undefined) ?? this.currentScene();
    if (!source?.root || !scene?.root || wouldLoop(project, scene, source)) return;
    const root = scene.root;
    let parent = findNode(root, parentId ?? root.id) ?? root;
    if (!nodeSpec(parent.type).canHaveChildren || parent.instance)
      parent = findParent(root, parent.id) ?? root;
    if (!canPlace(parent, source.root.type)) return;
    const node: SceneNode = {
      id: newId(),
      type: source.root.type,
      name: uniqueName(root, source.name),
      props: { ...source.root.props, ...(at ?? startIn(root, parent)) },
      instance: source.id,
      overrides: ["x", "y"],
      children: [],
    };
    const next = updateNode(root, parent.id, (p) => ({ ...p, children: [...p.children, node] }));
    this.changeTree(scene.id, next, `Placed ${source.name}`, {
      selectedId: node.id,
      inspecting: "node",
    });
    return node.id;
  }

  /** An instance's props go back to its scene's, except where it is. */
  resetOverrides(id: string) {
    const node = locateNode(this.state.project, id)?.node;
    if (!node?.instance) return;
    this.setProject(
      this.updateRoot(id, (n) => ({
        ...n,
        overrides: (n.overrides ?? []).filter((o) => o === "x" || o === "y"),
      })),
      {},
      `Reset ${node.name}`,
    );
  }

  /** Places a copy of a node tree (from the Backpack, say) inside `parentId`, or the edited scene's root. */
  insertNode(
    draft: DraftNode,
    parentId?: string,
    scripts: ScriptFile[] = [],
    styles: StyleFile[] = [],
  ) {
    const scene =
      (parentId ? sceneOfNode(this.state.project, parentId) : undefined) ?? this.currentScene();
    if (!scene) return;
    const scripted = bringScripts(this.state.project, draft, scripts);
    const styled = bringStyles(scripted.project, scripted.tree, styles);
    const root = scene.root;
    const { project, copy } = copyWithScripts(styled.project, root, styled.tree);
    if (!root) {
      this.changeTree(
        scene.id,
        copy,
        `Added ${copy.name}`,
        { selectedId: copy.id, inspecting: "node" },
        project,
      );
      return copy.id;
    }
    let parent = findNode(root, parentId ?? root.id) ?? root;
    if (!nodeSpec(parent.type).canHaveChildren) parent = findParent(root, parent.id) ?? root;
    if (!canPlace(parent, copy.type)) return;
    const next = updateNode(root, parent.id, (p) => ({ ...p, children: [...p.children, copy] }));
    this.changeTree(
      scene.id,
      next,
      `Added ${copy.name}`,
      { selectedId: copy.id, inspecting: "node" },
      project,
    );
    return copy.id;
  }

  moveNode(id: string, by: number) {
    const found = locateNode(this.state.project, id);
    if (!found) return;
    const root = found.scene.root!;
    const next = shiftNode(root, id, by);
    if (next !== root) this.changeTree(found.scene.id, next, `Moved ${found.node.name}`);
  }

  reparentNode(id: string, parentId: string, before?: string) {
    const found = locateNode(this.state.project, id);
    if (!found) return;
    const { scene, node } = found;
    const root = scene.root!;
    const parent = findNode(root, parentId);
    if (!parent || !nodeSpec(parent.type).canHaveChildren) return;
    if (!canPlace(parent, node.type)) return;
    const siblings = parent.children.filter((c) => c.id !== id);
    const index = before ? siblings.findIndex((c) => c.id === before) : -1;
    const next = reparentNode(root, id, parentId, index < 0 ? undefined : index);
    if (next !== root) this.changeTree(scene.id, next, `Moved ${node.name} into ${parent.name}`);
  }

  /**
   * Puts nodes that share a parent in a new Paragraph where the first of them is, as one step to
   * undo. It takes over what the first one said about its place on the page.
   */
  wrapInParagraph(ids: readonly string[]) {
    const wrap = paragraphParts(this.state.project, ids);
    if (!wrap) return;
    const { scene, parent, parts } = wrap;
    const first = parts[0]!;
    const paragraph = createNode("Paragraph", uniqueName(scene.root, "Paragraph"));
    const moved = ["expand", "alignSelf", "width", "maxHeight", "horizontalAlign"].filter(
      (name) =>
        name in first.props && !(name === "horizontalAlign" && first.props[name] === "left"),
    );
    for (const name of moved) paragraph.props[name] = first.props[name]!;
    const without = Object.fromEntries(
      Object.entries(first.props).filter(([name]) => !moved.includes(name)),
    );
    if ("expand" in first.props) without.expand = false;
    if (moved.includes("horizontalAlign")) without.horizontalAlign = "left";
    paragraph.children = first.instance ? parts : [{ ...first, props: without }, ...parts.slice(1)];
    const taken = new Set(parts);
    const next = updateNode(scene.root!, parent.id, (p) => ({
      ...p,
      children: p.children.flatMap((c) => (c === first ? [paragraph] : taken.has(c) ? [] : [c])),
    }));
    this.changeTree(scene.id, next, `Added ${paragraph.name}`, {
      sceneId: scene.id,
      selectedId: paragraph.id,
      inspecting: "node",
    });
    return paragraph.id;
  }

  changeNodeType(id: string, type: NodeType) {
    const found = locateNode(this.state.project, id);
    if (!found || found.node.type === type) return;
    const { scene, node } = found;
    const root = scene.root!;
    const fresh = createNode(type, node.name);
    const props = Object.fromEntries(
      Object.entries(fresh.props).map(([k, v]) => [
        k,
        typeof node.props[k] === typeof v ? node.props[k]! : v,
      ]),
    );
    const keepsChildren = nodeSpec(type).canHaveChildren;
    // The root has nowhere to put children it can't hold.
    if (!keepsChildren && node.children.length && id === root.id) return;
    const changed = (n: SceneNode): SceneNode => ({
      ...n,
      type,
      props,
      children: keepsChildren ? n.children : [],
    });
    let next = updateNode(root, id, changed);
    // Children it can't hold move up to sit right after it.
    if (!keepsChildren && node.children.length && id !== root.id) {
      const parent = findParent(next, id)!;
      const at = parent.children.findIndex((c) => c.id === id) + 1;
      next = updateNode(next, parent.id, (p) => ({
        ...p,
        children: [...p.children.slice(0, at), ...node.children, ...p.children.slice(at)],
      }));
    }
    this.changeTree(scene.id, next, `Changed ${node.name} to a ${type}`);
  }

  /** What a change that rewrote scripts needs besides the project: fresh checks and script views. */
  private scriptsChanged(project: Project): Partial<StudioState> {
    return {
      analyses: analyzeAll(project, this.state.analyses),
      reloads: this.bumpedReloads(project),
    };
  }

  setProp(id: string, name: string, value: PropValue) {
    const node = locateNode(this.state.project, id)?.node;
    // Scripts play a node's sounds by name, so a renamed sound renames them there.
    const renamed =
      name === "audio.sounds" && Array.isArray(value) && Array.isArray(node?.props["audio.sounds"])
        ? renamedSound(node.props["audio.sounds"], value)
        : undefined;
    this.remember(`prop:${id}:${name}`);
    const updated = this.updateRoot(id, (n) =>
      overridden({ ...n, props: { ...n.props, [name]: value } }, [name]),
    );
    const project =
      renamed && node
        ? mapFiles(updated, new Set(node.scripts), (s) => ({
            ...s,
            program: renameSoundRefs(s.program, ...renamed),
          }))
        : updated;
    this.setProject(
      project,
      renamed ? this.scriptsChanged(project) : {},
      `Changed ${name} of ${node?.name ?? "a node"}`,
    );
  }

  /** Changes the literal a script variable starts at, in the script itself. */
  setVariableStart(scriptId: string, name: string, value: Value) {
    const program = findScript(this.state.project, scriptId)?.script.program;
    const global = program?.globals.find((g) => g.name === name);
    const start = global?.value;
    if (!program || !start) return;
    let next: Expr | undefined;
    if (start.kind === "list") {
      const type = global.type ?? this.state.analyses[scriptId]?.checked.types.get(start.id);
      const records = [...BUILTIN_RECORDS, ...program.records];
      next = Array.isArray(value) ? writeValue(value, type, records, start) : undefined;
    } else {
      const kind =
        typeof value === "number" ? "number" : typeof value === "string" ? "text" : "boolean";
      if (start.kind === kind && start.value !== value) next = { ...start, value } as typeof start;
    }
    if (!next || next === start) return;
    const written = next;
    const globals = program.globals.map((g) => (g === global ? { ...g, value: written } : g));
    this.remember(`start:${scriptId}:${name}`);
    this.rewriteScript(scriptId, { ...program, globals });
  }

  /** The value that a block sets a prop to, for a key on the Animation timeline. */
  setKeyValue(scriptId: string, blockId: string, value: PropValue) {
    const program = findScript(this.state.project, scriptId)?.script.program;
    if (!program) return;
    const next = withKeyValue(program, blockId, value);
    if (sameProgram(program, next)) return;
    this.remember(`key:${scriptId}:${blockId}`);
    this.rewriteScript(scriptId, next);
  }

  /** A node's own value for a script's public variable; `undefined` goes back to the script's. */
  setPublicValue(id: string, scriptId: string, name: string, value: FieldValue | undefined) {
    const { project } = this.state;
    const node = locateNode(project, id)?.node;
    const program = findScript(project, scriptId)?.script.program;
    const data = program && publicData(program).find((f) => f.name === name);
    if (data && value !== undefined && !fitsType(value, data.type, recordsFor(project, program)))
      return;
    this.remember(`field:${id}:${scriptId}:${name}`);
    this.setProject(
      this.updateRoot(id, (n) => {
        const { [name]: _, ...rest } = n.fields?.[scriptId] ?? {};
        const values = value === undefined ? rest : { ...rest, [name]: value };
        const { [scriptId]: __, ...others } = n.fields ?? {};
        const fields = Object.keys(values).length ? { ...others, [scriptId]: values } : others;
        const { fields: ___, ...plain } = n;
        return Object.keys(fields).length ? { ...plain, fields } : plain;
      }),
      {},
      `Changed ${name} of ${node?.name ?? "a node"}`,
    );
  }

  setProps(id: string, props: Record<string, PropValue>) {
    const node = locateNode(this.state.project, id)?.node;
    this.remember(`props:${id}:${Object.keys(props).join()}`);
    this.setProject(
      this.updateRoot(id, (n) =>
        overridden({ ...n, props: { ...n.props, ...props } }, Object.keys(props)),
      ),
      {},
      `Moved ${node?.name ?? "a node"}`,
    );
  }

  /** Sets props on several nodes as one change, so a drag over all of them is one undo step. */
  setPropsOn(changes: ReadonlyMap<string, Record<string, PropValue>>) {
    if (!changes.size) return;
    const names = [...new Set([...changes.values()].flatMap((props) => Object.keys(props)))];
    let project = this.state.project;
    for (const [id, props] of changes)
      project = updateNodeIn(project, id, (n) =>
        overridden({ ...n, props: { ...n.props, ...props } }, Object.keys(props)),
      );
    this.remember(`props:${[...changes.keys()].join()}:${names.join()}`);
    this.setProject(project, {}, `Changed ${names.join(", ")} of ${changes.size} nodes`);
  }

  /** Drops an asset from Assets on a node, or on one of its Inspector sections; says whether it went anywhere. */
  /** `ids` is everything in the drag, when it has more than the grabbed asset. */
  dropAsset(id: string, assetId: string, section?: string, ids = [assetId]): boolean {
    const node = locateNode(this.state.project, id)?.node;
    const asset = findAsset(this.state.project, assetId);
    const all = ids.flatMap((one) => findAsset(this.state.project, one) ?? []);
    const next = node && asset && withAssets(node, all, asset, section);
    if (!node || !asset || !next) return false;
    const changed = Object.keys(next.props).filter((k) => next.props[k] !== node.props[k]);
    const project = this.updateRoot(id, () => overridden(next, changed));
    this.remember();
    this.setProject(
      project,
      next.modifiers === node.modifiers
        ? {}
        : { analyses: analyzeAll(project, this.state.analyses) },
      `Dropped ${asset.name} on ${node.name}`,
    );
    return true;
  }

  /** Images dropped on empty space: a Sprite for each, each a little further along. */
  dropSprites(parentId: string, ids: string[], at: { x: number; y: number }): boolean {
    const images = ids.flatMap((id) => {
      const asset = findAsset(this.state.project, id);
      return asset && isImage(asset) ? [assetRef(id)] : [];
    });
    this.together(() =>
      images.forEach((image, i) =>
        this.addNode(parentId, "Sprite", undefined, { x: at.x + i * 20, y: at.y + i * 20, image }),
      ),
    );
    return images.length > 0;
  }

  addModifier(id: string, name: ModifierName) {
    const node = locateNode(this.state.project, id)?.node;
    if (!node) return;
    const project = this.updateRoot(id, (n) => addModifier(n, name));
    this.remember();
    this.setProject(
      project,
      { analyses: analyzeAll(project, this.state.analyses) },
      `Added ${name} to ${node.name}`,
    );
  }

  removeAttribute(id: string, name: ModifierName) {
    const node = locateNode(this.state.project, id)?.node;
    if (!node) return;
    const project = this.updateRoot(id, (n) => removeAttribute(n, name));
    this.remember();
    this.setProject(
      project,
      { analyses: analyzeAll(project, this.state.analyses) },
      `Removed ${name} from ${node.name}`,
    );
  }

  moveModifier(id: string, from: number, to: number) {
    const node = locateNode(this.state.project, id)?.node;
    if (!node) return;
    const name = modifiersOf(node)[from];
    const project = this.updateRoot(id, (n) => moveModifier(n, from, to));
    if (project === this.state.project) return;
    this.remember();
    this.setProject(project, {}, `Moved ${name} on ${node.name}`);
  }

  moveScript(nodeId: string, from: number, to: number) {
    const node = locateNode(this.state.project, nodeId)?.node;
    if (!node) return;
    const script = scriptsOf(this.state.project, node)[from];
    const project = this.updateRoot(nodeId, (n) => moveScript(n, from, to));
    if (project === this.state.project) return;
    this.remember();
    this.setProject(project, {}, `Moved ${script?.name}.ts on ${node.name}`);
  }

  /** Adds a script file on no node and returns its id (ADR 0023). */
  addFile(folder?: string, kind: ScriptKind = getSetting("files.newScripts")) {
    const { project } = this.state;
    const file: ScriptFile = {
      id: newId(),
      name: freshScriptName(project, "script"),
      program: emptyProgram(),
      layout: {},
      ...(kind === "code" && { code: true as const }),
      ...(folder !== undefined && findFolder(project, folder) && { folder }),
    };
    const next = { ...project, files: [...(project.files ?? []), file] };
    this.setProject(
      next,
      { analyses: analyzeAll(next, this.state.analyses) },
      `Added ${file.name}.ts`,
    );
    return file.id;
  }

  /** An autoload runs beside every scene, and every script reads its public variables by its name. */
  setAutoload(id: string, on: boolean) {
    const { project } = this.state;
    const file = findFile(project, id);
    if (!file || !!file.autoload === on) return;
    const files = project.files?.map((f) => {
      if (f.id !== id) return f;
      const { autoload: _, server: __, ...rest } = f;
      return on ? { ...rest, autoload: true as const } : rest;
    });
    const next = { ...project, files };
    this.setProject(
      next,
      { analyses: analyzeAll(next, this.state.analyses) },
      on ? `Made ${file.name}.ts an autoload` : `Made ${file.name}.ts not an autoload`,
    );
  }

  /** A server script runs for a match, on the server, so it's never an autoload or the main file. */
  setServer(id: string, on: boolean) {
    const { project } = this.state;
    const file = findFile(project, id);
    if (!file || !!file.server === on) return;
    if (on && (mainFile(project)?.id === id || attachedTo(project, id).length)) return;
    const files = project.files?.map((f) => {
      if (f.id !== id) return f;
      const { autoload: _, server: __, ...rest } = f;
      return on ? { ...rest, server: true as const } : rest;
    });
    const next = { ...project, files };
    this.setProject(
      next,
      { analyses: analyzeAll(next, this.state.analyses) },
      on ? `Made ${file.name}.ts run on the server` : `Made ${file.name}.ts not run on the server`,
    );
  }

  /** Run starts this file in place of the main scene. */
  setMainFile(id: string) {
    const { project } = this.state;
    const file = findFile(project, id);
    if (!file || file.server || mainFile(project)?.id === id) return;
    this.setProject({ ...project, main: id }, {}, `Made ${file.name}.ts the main file`);
  }

  /** A script on a class's base runs on every node of that class. One per class for now. */
  addBaseScript(type: NodeClassName) {
    const existing = findBase(this.state.project, type)?.scripts?.[0];
    if (existing) return existing.id;
    const script = {
      id: newId(),
      name: freshScriptName(this.state.project, `Every${type}`),
      program: emptyProgram(),
      layout: {},
    };
    const project = updateBase(this.state.project, type, (b) => ({
      ...b,
      scripts: [...baseScripts(b), script],
    }));
    this.setProject(
      project,
      { analyses: analyzeAll(project, this.state.analyses) },
      `Added ${script.name}.ts to every ${type}`,
    );
    return script.id;
  }

  /** A new script file named after the node, in the Scripts folder, attached to it. */
  addScript(nodeId: string, kind: ScriptKind = getSetting("files.newScripts")) {
    const { project: before } = this.state;
    const node = locateNode(before, nodeId)?.node;
    if (!node) return;
    const folders = [...(before.folders ?? [])];
    const script: ScriptFile = {
      id: newId(),
      name: freshScriptName(before, codeName(node.name)),
      program: emptyProgram(),
      layout: {},
      ...(kind === "code" && { code: true as const }),
      extends: node.type,
      folder: folderNamed(folders, "Scripts").id,
    };
    const project = updateNodeIn(
      { ...before, folders, files: [...(before.files ?? []), script] },
      nodeId,
      (n) => attachScript(n, script.id),
    );
    this.setProject(
      project,
      { analyses: analyzeAll(project, this.state.analyses) },
      `Added ${script.name}.ts to ${node.name}`,
    );
    return script.id;
  }

  /** Attaches a script file to a node of its type, like dropping it on the node. */
  attachScript(nodeId: string, fileId: string) {
    const { project } = this.state;
    const node = locateNode(project, nodeId)?.node;
    const file = findFile(project, fileId);
    if (!node || !file || node.scripts?.includes(fileId) || !canAttach(project, file, node.type))
      return;
    const typed = file.extends
      ? project
      : {
          ...project,
          files: project.files!.map((f) => (f.id === fileId ? { ...f, extends: node.type } : f)),
        };
    const next = updateNodeIn(typed, nodeId, (n) => attachScript(n, fileId));
    this.setProject(
      next,
      { analyses: analyzeAll(next, this.state.analyses), reloads: this.bumpedReloads(next) },
      `Attached ${file.name}.ts to ${node.name}`,
    );
  }

  /** Why a script written as code can't become blocks: its typed code doesn't read yet. */
  blocksProblem(id: string): string | undefined {
    const script = findScript(this.state.project, id)?.script;
    const draft = script?.draft;
    if (!script || !draft) return undefined;
    const { problem } = typescript.parse!(draft.text, {
      scene: this.scene(id),
      className: script.name,
      previous: script.program,
      newId,
    });
    if (!problem) return undefined;
    const line = draft.text.slice(0, problem.from).split("\n").length;
    return `Line ${line} doesn't read as blocks yet: ${problem.message}`;
  }

  /** Makes a script one of blocks or of code; code that doesn't read as blocks stays code. */
  convertScript(id: string, kind: ScriptKind) {
    const ref = findScript(this.state.project, id);
    if (!ref || !!ref.script.code === (kind === "code")) return;
    if (kind === "blocks") {
      if (this.blocksProblem(id)) return;
      const typed = ref.script.draft?.text;
      if (typed !== undefined) this.applyText(id, typescript, typed);
    }
    const next = updateScript(this.state.project, id, (script) => {
      const { code: _, ...s } = script;
      return kind === "code" ? { ...s, code: true as const } : s;
    });
    this.setProject(
      next,
      { reloads: this.bumpedReloads(next) },
      `Opened ${ref.script.name}.ts as ${kind === "code" ? "Code" : "Blocks"}`,
    );
  }

  /** Takes a script off a node; the file stays in the project. */
  detachScript(nodeId: string, fileId: string) {
    const { project } = this.state;
    const node = locateNode(project, nodeId)?.node;
    const file = findFile(project, fileId);
    if (!node || !file || !node.scripts?.includes(fileId)) return;
    const next = keepOwnEvents(
      project,
      updateNodeIn(project, nodeId, (n) => detachScript(n, fileId)),
    );
    this.setProject(
      next,
      { analyses: analyzeAll(next, this.state.analyses), reloads: this.bumpedReloads(next) },
      `Removed ${file.name}.ts from ${node.name}`,
    );
  }

  renameScript(scriptId: string, name: string) {
    const { project } = this.state;
    const ref = findScript(project, scriptId);
    const trimmed = name.trim();
    if (!ref || ref.script.name === trimmed || scriptNameProblem(project, scriptId, trimmed))
      return;
    const next = updateScript(project, scriptId, (s) => ({ ...s, name: trimmed }));
    // The TypeScript view names the class after the file.
    this.setProject(
      next,
      { analyses: analyzeAll(next, this.state.analyses) },
      `Renamed ${ref.script.name}.ts to ${trimmed}.ts`,
    );
  }

  deleteScript(scriptId: string) {
    const ref = findScript(this.state.project, scriptId);
    if (!ref) return;
    const { project: before } = this.state;
    const project = ref.base
      ? updateBase(before, ref.base, (b) => ({
          ...b,
          scripts: baseScripts(b).filter((s) => s.id !== scriptId),
        }))
      : removeFile(before, scriptId);
    const { [scriptId]: _, ...analyses } = this.state.analyses;
    this.setProject(project, { analyses }, `Deleted ${ref.script.name}.ts`);
  }

  addHandler(nodeId: string, event: Program["scripts"][number]["event"]) {
    const node = locateNode(this.state.project, nodeId)?.node;
    const scriptId = node && (scriptsOf(this.state.project, node)[0]?.id ?? this.addScript(nodeId));
    const script = scriptId && findScript(this.state.project, scriptId)?.script;
    if (!scriptId || !script) return;
    this.rewriteScript(scriptId, {
      ...script.program,
      scripts: [...script.program.scripts, { id: newId(), event, body: [] }],
    });
    return scriptId;
  }

  private scriptName(scriptId: string) {
    return findScript(this.state.project, scriptId)?.script.name;
  }

  private scene(scriptId: string) {
    const { project } = this.state;
    const ref = findScript(project, scriptId);
    return sceneInfo(project, ref?.scene, ref?.node);
  }

  private updateProgram(id: string, program: Program, layout?: Layout) {
    return updateScript(this.state.project, id, (s) => ({
      ...s,
      program,
      ...(layout && { layout }),
    }));
  }

  /** Keeps where the canvas put blocks that had no place, and the ids it gave them; opening a script isn't an edit. */
  adoptCanvas(id: string, read: Program, layout: Layout) {
    const current = findScript(this.state.project, id)?.script;
    if (!current || !sameProgram(current.program, read)) return;
    const wasSaved = scriptUnsaved(this.state.workspace, current, undefined, "positions") === false;
    const program = sameJson(current.program, read) ? current.program : read;
    const project = updateScript(this.state.project, id, (s) => ({ ...s, program, layout }));
    this.set({ project });
    this.dirty = true;
    this.saver.maybeExecute(this.state.workspace, project, false);
    if (wasSaved) adoptSaved(this.state.workspace, findScript(project, id)!.script);
  }

  setScript(
    id: string,
    script: Program,
    layout: Layout,
    aliases: Map<string, string>,
    loose: string[],
  ) {
    const analyses = {
      ...this.state.analyses,
      [id]: analyze(script, this.scene(id), this.scriptName(id), aliases, loose),
    };
    const current = findScript(this.state.project, id)?.script;
    // A canvas reads itself back after every reload; that isn't an edit.
    const unchanged =
      current && sameJson(current.program, script) && sameJson(current.layout ?? {}, layout);
    if (unchanged) return this.set({ analyses });
    const next = updateScript(this.state.project, id, (s) => ({ ...s, program: script, layout }));
    // The canvas keeps this step itself, in its own event group.
    this.canvasEdit = true;
    try {
      this.setProject(
        next,
        { analyses: this.withOthers(next, current?.program, script, analyses) },
        this.editLabel(id),
      );
    } finally {
      this.canvasEdit = false;
    }
  }

  /** Other scripts read a script's public variables, so they're checked again when those change. */
  private withOthers(
    project: Project,
    before: Program | undefined,
    after: Program,
    analyses: Record<string, Analysis>,
  ) {
    const fields = (program: Program | undefined) =>
      JSON.stringify(program?.globals.map((g) => [g.name, !!g.public, g.type, g.value.kind]));
    return fields(before) === fields(after) ? analyses : analyzeAll(project, analyses);
  }

  /** `follows` marks a rewrite that finishes a canvas edit, so one undo takes back both. */
  rewriteScript(id: string, script: Program, layout?: Layout, { follows = false } = {}) {
    const before = findScript(this.state.project, id)?.script.program;
    const updated = this.updateProgram(id, script, layout);
    const next = followRenames(updated, id, before ? renamedPublic(before, script) : []);
    const analyses = {
      ...this.state.analyses,
      [id]: analyze(
        script,
        this.scene(id),
        this.scriptName(id),
        new Map(),
        this.state.analyses[id]?.loose ?? [],
      ),
    };
    this.chainEdit = follows;
    try {
      this.setProject(
        next,
        {
          analyses: this.withOthers(next, before, script, analyses),
          reloads: this.reloaded(updated, next, [id]),
        },
        this.editLabel(id),
      );
    } finally {
      this.chainEdit = false;
    }
  }

  private reloaded(before: Project, after: Project, ids: string[] = []) {
    const programs = new Map(allScripts(before).map(({ script }) => [script.id, script.program]));
    const changed = allScripts(after)
      .filter(({ script }) => programs.get(script.id) !== script.program)
      .map(({ script }) => script.id);
    const reloads = { ...this.state.reloads };
    for (const id of new Set([...ids, ...changed])) reloads[id] = (reloads[id] ?? 0) + 1;
    return reloads;
  }

  /** Finishes a canvas edit that renamed a script's public variables, so one undo takes back both. */
  followRenames(id: string, renames: Renames) {
    const { project } = this.state;
    const next = followRenames(project, id, renames);
    if (next === project) return;
    this.chainEdit = true;
    try {
      this.setProject(
        next,
        {
          analyses: analyzeAll(next, this.state.analyses),
          reloads: this.reloaded(project, next),
        },
        this.editLabel(id),
      );
    } finally {
      this.chainEdit = false;
    }
  }

  /** Reads a script's text view back into its program. With a problem, the program stays as it was. */
  applyText(id: string, language: ViewLanguage, text: string): AppliedText {
    const script = findScript(this.state.project, id)?.script;
    if (!script || !language.parse) return { spans: new Map() };
    const result = language.parse(text, {
      scene: this.scene(id),
      className: script.name,
      previous: script.program,
      newId,
    });
    if (result.problem) return { problem: result.problem };
    if (sortedJson(result.program) !== sortedJson(script.program)) {
      this.typing = id;
      try {
        this.rewriteScript(id, result.program);
      } finally {
        this.typing = undefined;
      }
    }
    if ("server" in result) this.setServer(id, result.server);
    return { spans: result.spans, warnings: result.warnings };
  }

  /** Keeps typed text with its script, so it saves even when it doesn't read yet. */
  setDraft(id: string, draft: NodeScript["draft"]) {
    const current = findScript(this.state.project, id)?.script.draft;
    if (current?.text === draft?.text && current?.base === draft?.base) return;
    const next = updateScript(this.state.project, id, (script) => {
      const { draft: _, ...s } = script;
      return draft ? { ...s, draft } : s;
    });
    this.typing = id;
    try {
      this.setProject(next);
    } finally {
      this.typing = undefined;
    }
    emit(this.editListeners);
  }

  private editLabel(id: string) {
    return `Edited ${findScript(this.state.project, id)?.script.name ?? "a"}.ts`;
  }

  openDialog(dialog: Dialog | null) {
    this.set({ dialog });
  }

  setBlockTheme(blockColors: BlockColors) {
    if (blockColors === getSetting("appearance.blockColors")) return;
    fadeChange(() => setSetting("appearance.blockColors", blockColors));
  }

  private printedStyle = JSON.stringify(codeStyle());

  syncSettings() {
    const blockTheme = shownBlockBase();
    if (this.state.blockTheme !== blockTheme) this.set({ blockTheme });
    const style = JSON.stringify(codeStyle());
    if (style === this.printedStyle) return;
    this.printedStyle = style;
    this.set({ analyses: analyzeAll(this.state.project, this.state.analyses) });
  }

  setLiveChanges(on: boolean) {
    const liveChanges = { ...this.state.liveChanges, [viewKind(this.state.project)]: on };
    this.set({ liveChanges });
    keepLiveChanges(liveChanges);
  }

  setRunnerOpen(runnerOpen: boolean) {
    this.set({ runnerOpen });
  }

  selectBlock(selection: StudioState["selectedBlock"]) {
    this.set({ selectedBlock: selection });
  }

  reveal(scriptId: string, blockId: string, { rename = false } = {}) {
    const ref = findScript(this.state.project, scriptId);
    this.set({
      reveal: { scriptId, blockId, seq: ++this.revealSeq, ...(rename && { rename }) },
      ...(ref && { selectedId: ref.node.id, sceneId: ref.scene.id, inspecting: "node" as const }),
    });
  }

  used(key: string) {
    const recency = [...this.state.recency.filter((k) => k !== key), key].slice(-30);
    this.set({ recency });
    try {
      localStorage.setItem(RECENCY_KEY, JSON.stringify(recency));
    } catch {
      // Recency is a convenience; losing it is fine.
    }
  }

  log(source: string, text: string, kind: OutputLine["kind"] = "log", at?: OutputLine["at"]) {
    // A script printing every frame (or many times in one) would redraw the Output each time, so
    // the lines from one burst go out together.
    let lines = this.pendingOutput;
    if (!lines) {
      lines = this.pendingOutput = [...this.state.output];
      queueMicrotask(() => this.flushOutput());
    }
    const last = lines.at(-1);
    if (
      last &&
      last.source === source &&
      last.text === text &&
      last.kind === kind &&
      last.at?.blockId === at?.blockId
    ) {
      lines[lines.length - 1] = { ...last, count: last.count + 1 };
      return;
    }
    lines.push({ id: this.nextLine++, source, text, kind, at, count: 1 });
  }

  private flushOutput() {
    const lines = this.pendingOutput;
    if (!lines) return;
    this.pendingOutput = null;
    this.set({ output: lines.slice(-500) });
  }

  clearOutput() {
    this.pendingOutput = null;
    this.set({ output: [] });
  }

  setRunning(running: boolean) {
    if (this.state.running === running) return;
    if (running) this.beforePlay = { workspace: this.state.workspace, project: this.state.project };
    this.set({
      running,
      followPlay: true,
      ...(!running && {
        live: null,
        clones: [],
        view: null,
        playingScene: null,
        playingTree: null,
      }),
    });
    this.keepSelectionInShown();
  }

  setAsked(asked: Asked | null) {
    if (asked === this.state.asked) return;
    this.set({ asked });
    this.keepSelectionInShown();
  }

  private beforePlay: { workspace: string; project: Project } | null = null;

  /** The project as it was at Run, if it has changed since and is still the open one. */
  takeBeforePlay(): Project | null {
    const before = this.beforePlay;
    this.beforePlay = null;
    if (!before || before.workspace !== this.state.workspace) return null;
    return sameProject(before.project, this.state.project) ? null : before.project;
  }

  discardPlayChanges(before: Project) {
    this.replaceProject(before, "Discarded changes made while playing");
  }

  private keepSelectionInShown() {
    const { state } = this;
    if (copyOf(state.selectedId)) {
      if (!spawnedNode(state, state.selectedId)) this.set({ selectedId: "" });
      return;
    }
    const shown = editedScene(state);
    const owner = sceneOfNode(state.project, state.selectedId);
    if (shown && owner && owner.id !== shown.id) this.set({ selectedId: shown.root?.id ?? "" });
  }

  setApp(
    live: LiveProps,
    clones: CloneView[],
    view: { x: number; y: number } | null,
    playingScene: string | null,
    playingTree: SceneNode | null = null,
    /** Whether the views go to a new playing scene. */
    followScene = true,
  ) {
    const { state } = this;
    if (
      live !== state.live ||
      clones !== state.clones ||
      view !== state.view ||
      playingScene !== state.playingScene ||
      playingTree !== state.playingTree
    ) {
      // A new playing scene brings the views back to it after a deliberate pick.
      const moved = playingScene !== state.playingScene;
      if (moved && !followScene)
        this.state = { ...state, sceneId: shownSceneId(state), followPlay: false };
      this.set({
        live,
        clones,
        view,
        playingScene,
        playingTree,
        ...(moved && followScene && { followPlay: true }),
      });
      this.keepSelectionInShown();
    }
  }
}

export const store: Store = import.meta.hot?.data.store
  ? Object.setPrototypeOf(import.meta.hot.data.store, Store.prototype)
  : new Store();
if (import.meta.hot) import.meta.hot.data.store = store;
setEnabledExtensions(() => store.state.project.extensions ?? []);
if (!import.meta.hot?.data.syncsSettings) {
  onSettingsChange(() => store.syncSettings());
  if (typeof window !== "undefined") onSystemScheme(() => store.syncSettings());
  if (import.meta.hot) import.meta.hot.data.syncsSettings = true;
}
registerWork({
  workspace: () => store.state.workspace,
  project: () => store.state.project,
  secure: () => store.secure(),
  names: () => projectNames(store.state.project),
});
if (typeof window !== "undefined" && !import.meta.hot?.data.flushes) {
  window.addEventListener("pagehide", () => protectWork("Page closed"));
  if (import.meta.hot) import.meta.hot.data.flushes = true;
}

/** The scene every scene-scoped view shows: the playing one while the views follow it, else the edited one. */
export function shownSceneId(s: StudioState): string {
  const playing = s.running && s.followPlay && s.playingScene;
  return playing && findScene(s.project, playing) ? playing : s.sceneId;
}

export const editedScene = (s: StudioState): Scene | undefined =>
  findScene(s.project, shownSceneId(s)) ?? mainScene(s.project);

/** The scene whose settings the Inspector shows. */
export const inspectedScene = (s: StudioState): Scene | undefined =>
  (s.inspectedScene && findScene(s.project, s.inspectedScene)) || editedScene(s);

/** Reads part of the studio's state; with `equal`, a selection that builds a new object each time
 * only re-renders when it differs. */
export function useStudio<T>(
  select: (state: StudioState) => T,
  equal?: (a: T, b: T) => boolean,
): T {
  const read = useMemo(() => {
    if (!equal) return () => select(store.state);
    let last: { value: T } | undefined;
    return () => {
      const next = select(store.state);
      if (last && equal(last.value, next)) return last.value;
      last = { value: next };
      return next;
    };
  }, [select, equal]);
  return useSyncExternalStore(store.subscribe, read);
}
