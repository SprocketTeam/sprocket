import { devLog } from "../devtools/events.ts";
import {
  type Asked,
  type Handling,
  check,
  codeName,
  CopyValue,
  fromCopies,
  identifierOf,
  plural,
  ProgramHasErrors,
  Runtime,
  StepBudget,
  SELF,
  type Diagnostic,
  type Program,
  type SceneHost,
  type SceneInfo,
  type StorageHost,
  type UrlParams,
  type Value,
} from "@sprocket/lang";
import {
  allNodes,
  attachedTo,
  copyInfo,
  anchorPoint,
  baseScriptsFor,
  modifiersOf,
  copyProps,
  copyValue,
  autoloads,
  cameraView,
  fileNode,
  findFile,
  findScene,
  findScript,
  isA,
  keptPropName,
  VECTOR_PROPS,
  modifierValues,
  mainFile,
  mainScene,
  nodeSpec,
  PROJECT_SETTINGS,
  publicData,
  publicFields,
  publicValues,
  recordsFor,
  SCENE_SETTINGS,
  sceneInfo,
  sceneKind,
  scriptsOf,
  scriptValue,
  settingsOf,
  specOf,
  type NodeClassName,
  type NodeScript,
  type Project,
  type FieldValue,
  type PropValue,
  type Scene,
  type SceneNode,
  type ScriptFile,
  transitionOf,
  type TransitionSpec,
  updateNode,
  showsSubscenes,
} from "./model.ts";
import { renameEventNodes } from "./refactor.ts";
import {
  eventsBetween,
  eventsOf,
  frameAt,
  frameTimes,
  lengthOf,
  overlaysOf,
  playhead,
  SHOWN,
  shownAt,
  spriteAnimations,
  type AnimationEvent,
  type SpriteAnimation,
} from "./keyframes.ts";
import {
  expandCopy,
  expandTree,
  isInsideInstance,
  rememberExpanded,
  subsceneIds,
  subsceneNode,
  startSubscene,
  type Expanded,
} from "./instances.ts";
import { silentAudio, type AudioHost } from "./audio.ts";
import { busEffects, effectsKey } from "./busEffects.ts";
import { busFor, busLevels, busOutputs, projectBuses, type Bus } from "./buses.ts";
import { soundItems } from "./sounds.ts";
import {
  canMeet,
  hasCollider,
  meetsOf,
  overlaps,
  pushOut,
  reach,
  shapeAt,
  type Meets,
  type Point,
} from "./collider.ts";
import { collisionLayers } from "./layers.ts";

export type LiveProps = Record<string, Record<string, PropValue>>;

export interface CloneView {
  key: string;
  of: string;
  within: string;
  ids: Record<string, string>;
}

export interface Placed {
  key: string;
  node: SceneNode;
  group: string;
  ids?: Record<string, string>;
  clone?: CloneView;
}

/** A node's children as the app shows them: each one's clones come right before it, like stamps. */
export function placedChildren(
  node: SceneNode,
  group: string,
  ids: Record<string, string> | undefined,
  clones: readonly CloneView[],
): Placed[] {
  return node.children.flatMap((child) => [
    ...clones
      .filter((c) => c.of === child.id && c.within === group)
      .map((c) => ({ key: c.key, node: child, group: c.key, ids: c.ids, clone: c })),
    { key: child.id, node: child, group, ids },
  ]);
}

export interface SceneRow extends Placed {
  depth: number;
  /** The node's live id, unique across clones. */
  liveId: string;
  /** In a clone, though maybe not its top. */
  cloned: boolean;
}

/** The scene's tree with its clones at their places, skipping what's inside a collapsed row. */
export function sceneRows(
  root: SceneNode,
  clones: readonly CloneView[],
  collapsed: ReadonlySet<string> = new Set(),
): SceneRow[] {
  const rows: SceneRow[] = [];
  const visit = (at: Placed, depth: number, cloned: boolean) => {
    const liveId = at.ids?.[at.node.id] ?? at.node.id;
    rows.push({ ...at, depth, liveId, cloned });
    if (collapsed.has(liveId)) return;
    for (const child of placedChildren(at.node, at.group, at.ids, clones))
      visit(child, depth + 1, cloned || !!child.clone);
  };
  visit({ key: root.id, node: root, group: "" }, 0, false);
  return rows;
}

export interface SessionHost {
  print(node: SceneNode, scriptId: string, text: string): void;
  error(node: SceneNode, scriptId: string, message: string, nodeId?: string): void;
  info(message: string): void;
  storage?(): StorageHost;
  /** Whether a key is held in the app now, for `keyDown`. */
  keyDown?(key: string): boolean;
  keyPressTime?(key: string): number;
  /** `live` or `clones` changed. */
  changed?(): void;
  /** Scripts were swapped, so hats and keys need listening to again. */
  rewired?(): void;
  /** A spawned copy's scripts are about to start, before the step ends and `rewired` is called. */
  spawned?(): void;
  /** Where Audio modifiers and Sounds play; silent without one. */
  audio?: AudioHost;
  /** `hide mouse cursor` and `show mouse cursor`. */
  setCursorHidden?(hidden: boolean): void;
  /** `set mouse cursor to`, a standard cursor or one of the project's images. */
  setCursor?(cursor: string): void;
  setCursorImage?(image: string): void;
  copyText?(text: string): void;
  /** `confirm` and `ask` show their question over the game. Without them, the answer is no or empty. */
  confirm?(question: string): Asked<boolean>;
  ask?(question: string): Asked<string>;
  /** A shaking camera moved its view this far, in game pixels; 0 and 0 when it's still. */
  shake?(x: number, y: number): void;
  /** The parameters of the page's address. */
  urlParams?: UrlParams;
  /** The address that opens this project, with values in it; empty where it has none. */
  projectLink?(values: Record<string, string>): string;
  /** Called just before a subscene or scene changes, while the old one still shows. */
  transition?(transition: Transition): void;
  /** The clock, in milliseconds, for pausing the game when one frame takes seconds. */
  now?(): number;
  /** Time a script took, without the scripts it set off. `frame` is false for an event between or
   * before the frame's own turn. Undefined while nobody is looking. */
  readonly scriptTime?: (script: string, ms: number, ran: boolean, frame: boolean) => void;
  /** No step, call depth, clone, sound, list, text or frame time limits (Stop Runaway Scripts off). */
  unlimited?: boolean;
}

/** The scene a subscene (or a subscene's subscene) runs in. */
function topScene(project: Project, scene: Scene): Scene {
  let at = scene;
  for (const seen = new Set<string>(); at.parent && !seen.has(at.id);) {
    seen.add(at.id);
    const up = findScene(project, at.parent);
    if (!up) break;
    at = up;
  }
  return at;
}

/** Which of `top`'s own subscenes holds `scene`. */
function childOf(project: Project, top: Scene, scene: Scene): string {
  let at = scene;
  for (const seen = new Set<string>(); at.parent && at.parent !== top.id && !seen.has(at.id);) {
    seen.add(at.id);
    const up = findScene(project, at.parent);
    if (!up) break;
    at = up;
  }
  return at.id;
}

export interface Transition extends TransitionSpec {
  /** The Subscenes node's live id for a subscene, or "" for a whole scene. */
  within: string;
  /** 1 to a later subscene, -1 to an earlier one. */
  direction: 1 | -1;
}

/** A copy `spawn` made: at the top of the scene, or inside the node with the id `within`. */
interface Spawned {
  node: SceneNode;
  within?: string;
  /** The placed scene whose script spawned it, which hears its signals wherever it is. */
  by?: string;
}

interface Instance {
  key: string;
  within: string;
  root: SceneNode;
  /** Live ids by node id; a node it doesn't hold is looked up in `parent`. */
  ids: Map<string, string>;
  parent?: Instance;
}

interface Built {
  from: SceneNode | null;
  project: Project;
  level: LevelState | null;
  spawned: Spawned[];
  tree?: SceneNode | null;
  expanded?: Expanded;
  /** Whether `expanded.placed` is this session's to change. */
  ownsPlaced?: boolean;
}

interface CheckedInfo {
  info: SceneInfo;
  /** The info as text, to tell when it changed. */
  shape: string;
  /** What checking each program against it found. */
  checked: WeakMap<Program, readonly Diagnostic[]>;
}

interface Entry {
  node: SceneNode;
  script: string;
  /** For a base's script: the class it's on, which is how the script names its node. */
  base?: NodeClassName;
  program: Program;
  shape: string;
  instance: Instance;
  runtime: Runtime;
  /** Problems that keep this script from running. */
  problems?: readonly Diagnostic[];
  /** With problems: the last version that ran, which still has the variables' values. */
  last?: Runtime;
  warned?: boolean;
}

interface Timer {
  node: SceneNode;
  left: number;
  /** The clone it's in; "" for the scene itself. */
  group: string;
}

const lastRun = (entry?: Entry) => (entry?.problems ? entry.last : entry?.runtime);

function addTo<T>(map: Map<string, T[]>, key: string, value: T) {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

const timersIn = (root: SceneNode, group: string): Timer[] =>
  allNodes(root)
    .filter((n) => n.type === "Timer")
    .map((node) => ({ node, left: Number(node.props.seconds ?? 1), group }));

// Scratch's limit, so a clone that clones itself can't freeze the tab.
const MAX_CLONES = 300;
const MAX_VOICES = 100;
const SLOW_FRAME = 2000;
// Copies whose start scripts spawn more start on the next frame past this depth.
const MAX_SPAWN_DEPTH = 8;
const SUBSTEP = 1 / 120;
const MAX_SUBSTEPS = 16;
const VELOCITY_X = "physics.velocity.x";
const VELOCITY_Y = "physics.velocity.y";

// "next" and "restart" move on; other text is a subscene's name, a number its place from 1.
type SubsceneMove = number | string;

/** Which subscene the showing scene's Subscenes node is on (ADR 0028). */
interface LevelState {
  levelsId: string;
  index: number;
  /** New for every showing, so a restarted level is placed fresh. */
  key: string;
}

function liveIdOf(instance: Instance | undefined, nodeId: string): string {
  for (let at = instance; at; at = at.parent) {
    const id = at.ids.get(nodeId);
    if (id) return id;
  }
  return nodeId;
}

const BOXES = ["TextField", "Range", "Picker", "CheckBox", "Switch"] as const;
const isBox = (node: SceneNode) => BOXES.some((type) => isA(node.type, type));
const valueProp = (box: SceneNode) =>
  box.type === "CheckBox" ? "checked" : box.type === "Switch" ? "on" : "value";

interface TreeKinds {
  physics: SceneNode[];
  colliders: SceneNode[];
  audio: SceneNode[];
  animated: SceneNode[];
}

interface TreeIndex {
  byId: Map<string, SceneNode>;
  /** The id of the node each node is in. */
  parentOf: Map<string, string>;
  /** Every node in order, as allNodes gives them; found again after the tree grows. */
  all?: SceneNode[];
  kinds?: TreeKinds;
}

const indexes = new WeakMap<SceneNode, TreeIndex>();

// Scripts look nodes up by id many times a frame, so each tree is walked once.
function indexOf(root: SceneNode): TreeIndex {
  let index = indexes.get(root);
  if (index) return index;
  const all: SceneNode[] = [];
  index = { byId: new Map(), parentOf: new Map(), all };
  addToIndex(index, root, all);
  indexes.set(root, index);
  return index;
}

function addToIndex(index: TreeIndex, node: SceneNode, all: SceneNode[]) {
  const { byId, parentOf } = index;
  all.push(node);
  if (!byId.has(node.id)) byId.set(node.id, node);
  for (const child of node.children) {
    if (!parentOf.has(child.id)) parentOf.set(child.id, node.id);
    addToIndex(index, child, all);
  }
}

function nodesOf(root: SceneNode | null): readonly SceneNode[] {
  if (!root) return [];
  const index = indexOf(root);
  return (index.all ??= allNodes(root));
}

/** The tree with one node's children changed. Only the nodes above are copied, and the index moves along. */
function withChildren(
  root: SceneNode,
  id: string,
  change: (children: SceneNode[]) => SceneNode[],
): SceneNode {
  const index = indexOf(root);
  const { byId, parentOf } = index;
  const was = byId.get(id)!;
  let node: SceneNode = { ...was, children: change(was.children) };
  byId.set(id, node);
  for (let up = parentOf.get(id); up !== undefined; up = parentOf.get(up)) {
    const child = node;
    const above = byId.get(up)!;
    node = { ...above, children: above.children.map((c) => (c.id === child.id ? child : c)) };
    byId.set(up, node);
  }
  index.all = undefined;
  index.kinds = undefined;
  indexes.delete(root);
  indexes.set(node, index);
  return node;
}

function findInside(node: SceneNode, name: string): SceneNode | undefined {
  for (const child of node.children) {
    const found = child.name === name ? child : findInside(child, name);
    if (found) return found;
  }
}

const NO_KINDS: TreeKinds = { physics: [], colliders: [], audio: [], animated: [] };

// The nodes each frame's physics, collisions, sounds and animations go through.
function kindsOf(root: SceneNode | null): TreeKinds {
  if (!root) return NO_KINDS;
  const index = indexOf(root);
  if (index.kinds) return index.kinds;
  const kinds: TreeKinds = { physics: [], colliders: [], audio: [], animated: [] };
  for (const node of nodesOf(root)) {
    const modifiers = modifiersOf(node);
    if (modifiers.includes("Physics")) kinds.physics.push(node);
    if (hasCollider(node)) kinds.colliders.push(node);
    if (modifiers.includes("Audio")) kinds.audio.push(node);
    if (isA(node.type, "Sprite") && node.children.some((c) => c.type === "Animation"))
      kinds.animated.push(node);
  }
  return (index.kinds = kinds);
}

const liveGroups = new WeakMap<LiveProps, Map<string, string[]>>();
const NO_IDS: readonly string[] = [];

// A node's live ids (its own and its clones'), grouped once for each set of live props.
interface Clip {
  times: number[];
  length: number;
  loop: boolean;
  events: AnimationEvent[];
  over: string[];
}

const clips = new WeakMap<SceneNode, Clip>();

// An Animation's timing, read from its props once rather than every frame.
function clipOf(anim: SceneNode): Clip {
  let clip = clips.get(anim);
  if (!clip) {
    const { props } = anim;
    clip = {
      times: frameTimes(props),
      length: lengthOf(props),
      loop: props.loop !== false,
      events: eventsOf(props),
      over: overlaysOf(anim),
    };
    clips.set(anim, clip);
  }
  return clip;
}

const spriteClipCache = new WeakMap<SceneNode, { anims: SceneNode[]; drawn: SpriteAnimation[] }>();

function spriteClips(sprite: SceneNode) {
  let found = spriteClipCache.get(sprite);
  if (!found) {
    found = {
      anims: sprite.children.filter((c) => c.type === "Animation" && c.props.enabled !== false),
      drawn: spriteAnimations(sprite),
    };
    spriteClipCache.set(sprite, found);
  }
  return found;
}

function liveIdsByNode(live: LiveProps): Map<string, string[]> {
  let groups = liveGroups.get(live);
  if (groups) return groups;
  groups = new Map();
  for (const id of Object.keys(live)) {
    const cut = id.indexOf("~");
    const base = cut < 0 ? id : id.slice(0, cut);
    const list = groups.get(base);
    if (list) list.push(id);
    else groups.set(base, [id]);
  }
  liveGroups.set(live, groups);
  return groups;
}

const nodeIn = (root: SceneNode | null, id: string) =>
  root ? indexOf(root).byId.get(id) : undefined;

function ancestors(root: SceneNode | null, node: SceneNode): SceneNode[] {
  const found: SceneNode[] = [];
  if (!root) return found;
  const { byId, parentOf } = indexOf(root);
  for (let id = parentOf.get(node.id); id !== undefined; id = parentOf.get(id))
    found.push(byId.get(id)!);
  return found;
}

const designOf = (root: SceneNode | null): LiveProps =>
  Object.fromEntries(allNodes(root).map((n) => [n.id, propsOf(n)]));

// The class's defaults under the node's own props, so scripts and checks see every prop.
const propsOf = (node: SceneNode) =>
  copyProps({
    ...Object.fromEntries(specOf(node).props.map((p) => [p.name, p.default])),
    ...node.props,
  });

const unset = (node: SceneNode, was: SceneNode) =>
  Object.fromEntries(
    specOf(node)
      .props.filter((p) => p.name in was.props && !(p.name in node.props))
      .map((p) => [p.name, p.default]),
  );

interface Running {
  script: NodeScript;
  base?: NodeClassName;
  /** The node the script's SceneInfo is built from (the base holder for a base script). */
  owner: SceneNode;
}

// What starts again after a live edit (ADR 0008): every script that was mid-way, and the start
// scripts that changed (all of them when the old code couldn't run).
function liveRestarts(
  old: Entry | undefined,
  program: Program,
  start: "started" | "cloned",
): { scriptId: string; args: Value[] }[] {
  if (!old || old.problems)
    return program.scripts
      .filter((s) => s.event.kind === start)
      .map((s) => ({ scriptId: s.id, args: [] }));
  const { running } = old.runtime;
  const before = new Map(old.program.scripts.map((s) => [s.id, JSON.stringify(s)]));
  const changed = program.scripts
    .filter((s) => s.event.kind === start && before.get(s.id) !== JSON.stringify(s))
    .filter((s) => !running.some((r) => r.scriptId === s.id))
    .map((s) => ({ scriptId: s.id, args: [] }));
  return [...running, ...changed];
}

/**
 * One play of the learner's app, from Run until Stop. The studio and lesson checks both
 * drive this, so a check sees exactly what a human would.
 */
interface Checking {
  text: string;
  field: string;
  form?: string;
  scripts: Handling[];
}

export class AppSession {
  live: LiveProps;
  clones: CloneView[] = [];
  /** Each script's static variables, shared by every node running it; they last the whole run. */
  private readonly shared = new Map<string, Map<string, Value>>();
  /** Where a smoothing camera's view is now, catching up to the camera; null when none smooths. */
  view: { x: number; y: number } | null = null;
  /** The page or scene that's showing. Only its nodes exist and only its scripts run. */
  sceneId = "";
  /** The script file that's running in place of a scene, if any (ADR 0023). */
  fileId = "";
  private project: Project;
  private scene: Instance;
  private pendingScene: string | null = null;
  private list: Entry[] = [];
  /** Copies' scripts go at the end of the list until something needs them in the tree's order. */
  private unordered = false;
  private entriesByNode: Map<string, Entry[]> | null = null;
  /** Autoload files' scripts: they run from Run until Stop, whatever scene shows. */
  private autoloadEntries: Entry[] = [];
  private timers: Timer[] = [];
  private byName = new Map<string, string>();
  private instances = new Map<string, Instance>();
  private touched = new Set<string>();
  /** Pairs of hitboxes overlapping as of the last frame, so `touched` is sent once per contact. */
  private contacts = new Set<string>();
  /** Pairs of a moving body and a solid it was pushed out of last frame, so `bumped` is sent once per hit. */
  private bumps = new Set<string>();
  private attempts = new Map<string, number>();
  /** Boxes whose custom check is still going, by live id. */
  private checking = new Map<string, Checking>();
  /** Forms to submit once their boxes' checks are done, by the same key as `attempts`. */
  private submitting = new Map<string, { form: string; group: string }>();
  private made = 0;
  private stale = false;
  /** Live ids being dragged by the player: Physics leaves them alone. */
  private held = new Set<string>();
  private level: LevelState | null = null;
  private pendingSubscene: SubsceneMove | null = null;
  /** A `with ( ▾ ) transition` block's kind, used over the node's own for that one switch. */
  private pendingTransition: string | undefined;
  /** Scenes placed while running, by `spawn`. */
  private spawned: Spawned[] = [];
  /** Spawned nodes made pickable or unpickable in the editor, by id. */
  private readonly pickable = new Map<string, boolean>();
  /** The copies that scripts were handed by a signal, by live id. */
  private readonly copies = new Map<string, CopyValue>();
  private spawnDepth = 0;
  private loads = 0;
  private ticking = false;
  private readonly budget = new StepBudget();
  /** While above 0, prop changes wait for the next flush instead of each redrawing. */
  private batching = 0;
  /** Paused by `pause game`: only nodes that run while paused go on. */
  paused = false;
  private shaking: { id: string; strength: number; seconds: number; left: number } | null = null;
  /** Seconds left of `hit stop`. */
  private frozen = 0;
  /** The control with the keyboard focus. */
  private focused: { liveId: string; name: string; group: string; nodeId: string } | null = null;
  /** Playing voices of Audio modifiers' sounds, by voice id: the node's live id and the sound's name. */
  private voices = new Map<
    string,
    {
      owner: string;
      name: string;
      sceneOnly: boolean;
      /** Its scene is gone, and it plays on to its end without it. */
      left?: boolean;
    }
  >();
  /** The next look at who is here follows a change of subscene. */
  private subsceneChanged = false;
  /** Nodes with Audio seen since the scene started, so their sounds autoplay once. */
  private heardAudio = new Set<string>();
  /** The mixer's levels last sent to the speakers. */
  private mixed = "";
  private busCache: { settings: Project["settings"]; buses: Bus[] } | null = null;
  private syncedBuses: Bus[] | null = null;
  /** What scripts changed about each bus until the game stops, over the project's. */
  private volumes: Record<string, Partial<Pick<Bus, "volume" | "mute">>> = {};
  /** Each animating Sprite's animation and how far into it it is. */
  private animations = new Map<
    string,
    { name: string; time: number; step: number; done: boolean; overlayTime: number }
  >();
  /** The tree or its scripts changed in a way the next flush has to send. */
  private grew = false;
  private rewire = false;
  private built: Built | null = null;
  /** What scripts are checked against, for each scene and node, until the project changes. */
  private infos: {
    project: Project;
    byScene: Map<Scene | undefined, WeakMap<SceneNode, CheckedInfo>>;
  } | null = null;

  constructor(
    project: Project,
    private readonly host: SessionHost,
  ) {
    this.project = project;
    this.sceneId = mainScene(project)?.id ?? "";
    this.live = designOf(this.root);
    this.scene = { key: "", within: "", root: this.root!, ids: new Map() };
    this.reindex();
  }

  get playing(): Scene | undefined {
    return findScene(this.project, this.sceneId);
  }

  private get current(): Built {
    const from = this.playing?.root ?? null;
    const { project, level, spawned, built: b } = this;
    if (b && b.from === from && b.project === project && b.level === level && b.spawned === spawned)
      return b;
    return (this.built = { from, project, level, spawned });
  }

  /** The showing scene's tree as it is while running: its level and what was spawned placed in it. */
  get tree(): SceneNode | null {
    const { current } = this;
    if (current.tree !== undefined) return current.tree;
    current.tree = this.buildTree(current.from);
    if (current.tree && current.expanded)
      rememberExpanded(this.project, current.tree, current.expanded);
    return current.tree;
  }

  private buildTree(from: SceneNode | null): SceneNode | null {
    let root = from;
    const level = this.level;
    if (root && level)
      root = updateNode(root, level.levelsId, (levels) => {
        const child = subsceneNode(this.project, levels, level.index, level.key);
        return { ...levels, children: child ? [child] : [] };
      });
    if (root && this.spawned.length) {
      const top = this.spawned.filter((s) => s.within === undefined).map((s) => s.node);
      const inside: Record<string, SceneNode[]> = {};
      for (const { node, within } of this.spawned)
        if (within !== undefined) (inside[within] ??= []).push(node);
      root = { ...root, children: [...root.children, ...top], spawned: inside };
    }
    return root;
  }

  // Instances of other scenes are expanded into copies of those scenes' trees (ADR 0024).
  private get expanded(): Expanded {
    const { current } = this;
    if (current.expanded) return current.expanded;
    current.expanded = expandTree(this.project, this.tree);
    // Expanded again, so what was changed on the copies is put back.
    for (const [id, on] of this.pickable) this.markPickable(id, on);
    return this.current.expanded!;
  }

  private markPickable(id: string, on: boolean) {
    const { root } = this;
    if (!root) return false;
    const { byId, parentOf } = indexOf(root);
    const node = byId.get(id);
    const parent = parentOf.get(id);
    if (!node || parent === undefined || !node.unpickable === on) return false;
    const { unpickable: _, ...rest } = node;
    const next: SceneNode = on ? rest : { ...rest, unpickable: true };
    byId.set(id, next);
    const placed = this.ownPlaced();
    this.regrow(
      withChildren(root, parent, (c) => c.map((n) => (n.id === id ? next : n))),
      placed,
      this.spawned,
    );
    return true;
  }

  /** Lets clicks in the editor through a spawned node, or takes them again, until the run ends. */
  setPickable(id: string, on: boolean) {
    if (!this.markPickable(id, on)) return;
    this.pickable.set(id, on);
    this.host.changed?.();
  }

  private get root(): SceneNode | null {
    return this.expanded.root;
  }

  private nodeAt(id: string): SceneNode | undefined {
    return nodeIn(this.root, id);
  }

  private liveIdsOf(nodeId: string): readonly string[] {
    return liveIdsByNode(this.live).get(nodeId) ?? NO_IDS;
  }

  private get entries(): Entry[] {
    if (!this.unordered) return this.list;
    this.unordered = false;
    const at = new Map(nodesOf(this.root).map((n, i) => [n.id, i]));
    const own = this.list.filter((e) => !e.instance.key);
    for (const entry of own) entry.node = this.nodeAt(entry.node.id) ?? entry.node;
    own.sort((a, b) => (at.get(a.node.id) ?? 0) - (at.get(b.node.id) ?? 0));
    return (this.list = [...own, ...this.list.filter((e) => e.instance.key)]);
  }

  private set entries(entries: Entry[]) {
    this.list = entries;
    this.unordered = false;
    this.entriesByNode = null;
  }

  private entriesOn(nodeId: string): readonly Entry[] {
    if (!this.entriesByNode) {
      this.entriesByNode = new Map();
      for (const entry of this.list) addTo(this.entriesByNode, entry.node.id, entry);
    }
    return this.entriesByNode.get(nodeId) ?? [];
  }

  private infoFor(scene: Scene | undefined, node: SceneNode): CheckedInfo {
    if (this.infos?.project !== this.project)
      this.infos = { project: this.project, byScene: new Map() };
    const { byScene } = this.infos;
    let byNode = byScene.get(scene);
    if (!byNode) byScene.set(scene, (byNode = new WeakMap()));
    let found = byNode.get(node);
    if (!found) {
      const info = sceneInfo(this.project, scene, node);
      byNode.set(node, (found = { info, shape: JSON.stringify(info), checked: new WeakMap() }));
    }
    return found;
  }

  /** What a script on this node checks against: the scene it was written in. */
  private infoOf(node: SceneNode, scriptId?: string) {
    const from = this.expanded.placed.get(node.id);
    const source = from && nodeIn(from.scene.root, from.sourceId);
    if (source && (!scriptId || source.scripts?.includes(scriptId)))
      return this.infoFor(from.scene, source);
    return this.infoFor(this.playing, node);
  }

  // Started and reconciled scripts must agree, or every edit restarts scripts in placed scenes.
  private shapeOf(node: SceneNode, scriptId: string, owner: SceneNode, base?: NodeClassName) {
    return (base ? this.infoFor(this.playing, owner) : this.infoOf(node, scriptId)).shape;
  }

  /** A name as a script on `node` means it: inside its instance first, then the scene. */
  private resolveName(node: SceneNode, name: string): string | undefined {
    const from = this.expanded.placed.get(node.id);
    if (from) {
      const scope = this.nodeAt(from.scope);
      if (scope && name === from.rootName) return scope.id;
      const inside = scope && findInside(scope, name);
      if (inside) return inside.id;
    }
    return this.byName.get(name);
  }

  /** Every script that can't run, with why. */
  get problems(): { node: SceneNode; script: string; diagnostic: Diagnostic }[] {
    return this.allEntries.flatMap(({ node, script, problems, instance }) =>
      instance.key ? [] : (problems ?? []).map((diagnostic) => ({ node, script, diagnostic })),
    );
  }

  get runtimes(): { node: SceneNode; runtime: Runtime }[] {
    return this.allEntries
      .filter((e) => !e.problems)
      .map(({ node, runtime }) => ({ node, runtime }));
  }

  /** Every script that's running, with the file it's from and its node, for the debugger. */
  get scripts(): { scriptId: string; node: SceneNode; runtime: Runtime }[] {
    return [...this.autoloadEntries, ...this.list]
      .filter((e) => !e.problems)
      .map((e) => ({ scriptId: e.script, node: e.node, runtime: e.runtime }));
  }

  runtimeOf(scriptId: string): Runtime | undefined {
    const entry = this.allEntries.find((e) => e.script === scriptId && !e.instance.key);
    return entry && !entry.problems ? entry.runtime : undefined;
  }

  /** What a value on the canvas reads from. It works while the script has problems too. */
  readerOf(scriptId: string): Runtime | undefined {
    const entry = this.allEntries.find((e) => e.script === scriptId && !e.instance.key);
    return entry?.last ?? entry?.runtime;
  }

  /** The script's runtime on this node, or its only runtime when it runs on one node (a placed scene's). */
  runtimeOn(scriptId: string, nodeId: string): Runtime | undefined {
    const running = this.allEntries.filter(
      (e) => e.script === scriptId && !e.instance.key && !e.problems,
    );
    const own = running.find((e) => e.node.id === nodeId);
    return (own ?? (running.length === 1 ? running[0] : undefined))?.runtime;
  }

  private get allEntries(): Entry[] {
    return [...this.autoloadEntries, ...this.entries];
  }

  /** Resets everything to the project's design, then starts the autoloads and the main scene (or `sceneId`, `alone` without its parent scenes). */
  run(sceneId?: string, alone = false): boolean {
    this.shared.clear();
    this.stopAutoloads();
    this.startAutoloads();
    const file = sceneId ? undefined : mainFile(this.project);
    const started = file
      ? this.startFile(file)
      : sceneId
        ? alone
          ? ((this.sceneId = sceneId), this.startScene())
          : this.startAt(sceneId)
        : this.startMainScene();
    if (!started) return false;
    for (const entry of this.autoloadEntries) entry.runtime.begin("started");
    return true;
  }

  /** A subscene runs inside its top-level scene, showing on that scene's Subscenes node (ADR 0028). */
  private startAt(sceneId: string) {
    const at = findScene(this.project, sceneId);
    const top = at && topScene(this.project, at);
    this.sceneId = top?.id ?? sceneId;
    return this.startScene(top && top !== at ? childOf(this.project, top, at!) : undefined);
  }

  private startMainScene() {
    this.sceneId = mainScene(this.project)?.id ?? "";
    return this.startScene();
  }

  private autoloadShape = (node: SceneNode) =>
    JSON.stringify(sceneInfo(this.project, undefined, node));

  private startAutoloads() {
    this.autoloadEntries = autoloads(this.project).map((file) => {
      const node = fileNode(file);
      const instance: Instance = { key: "", within: "", root: node, ids: new Map() };
      return this.makeEntry(node, file.id, file.program, instance, this.autoloadShape(node));
    });
  }

  private stopAutoloads() {
    for (const entry of this.autoloadEntries) entry.runtime.stop();
    this.autoloadEntries = [];
  }

  /** Edits to autoloads apply while playing too; one turned on starts, one turned off stops. */
  private reconcileAutoloads() {
    const old = new Map(this.autoloadEntries.map((e) => [e.script, e]));
    let swapped = false;
    this.autoloadEntries = autoloads(this.project).map((file) => {
      const node = fileNode(file);
      const shape = this.autoloadShape(node);
      const was = old.get(file.id);
      old.delete(file.id);
      if (was && was.program === file.program && was.shape === shape) return { ...was, node };
      if (was?.runtime.state === "paused") return was;
      swapped = true;
      const entry = this.makeEntry(
        node,
        file.id,
        file.program,
        { ...(was?.instance ?? { key: "", within: "", ids: new Map() }), root: node },
        shape,
      );
      if (!entry.problems) {
        if (was && !was.problems) entry.runtime.adopt(was.runtime);
        entry.runtime.restart(liveRestarts(was, file.program, "started"));
      } else entry.last = lastRun(was);
      was?.runtime.stop();
      return entry;
    });
    for (const gone of old.values()) {
      gone.runtime.stop();
      swapped = true;
    }
    if (swapped) this.host.rewired?.();
  }

  /** Runs one script file on its own: no scene, so no nodes, just its handlers and `print`. */
  private startFile(file: ScriptFile): boolean {
    this.clearScene();
    this.pendingScene = null;
    this.fileId = file.id;
    this.sceneId = "";
    this.reindex();
    this.live = {};
    this.clones = [];
    this.contacts.clear();
    this.bumps.clear();
    this.attempts.clear();
    this.checking.clear();
    this.submitting.clear();
    const node = fileNode(file);
    this.scene = { key: "", within: "", root: node, ids: new Map() };
    this.instances = new Map([["", this.scene]]);
    this.host.changed?.();
    const shape = JSON.stringify(sceneInfo(this.project, undefined, node));
    this.entries = [this.makeEntry(node, file.id, file.program, this.scene, shape)];
    this.host.rewired?.();
    if (this.problems.length) return false;
    for (const entry of this.entries) entry.runtime.begin("started");
    return true;
  }

  /** Builds the scene fresh from its design and starts its `when Run clicked` scripts. */
  private startScene(subsceneId?: string): boolean {
    this.clearScene();
    this.fileId = "";
    this.held.clear();
    this.pendingScene = null;
    this.pendingSubscene = null;
    this.pendingTransition = undefined;
    this.spawned = [];
    this.pickable.clear();
    const levels = allNodes(this.playing?.root ?? null).find((n) => showsSubscenes(n.type));
    this.level = levels
      ? {
          levelsId: levels.id,
          index: subsceneId
            ? Math.max(0, subsceneIds(this.project, levels).indexOf(subsceneId))
            : startSubscene(this.project, levels),
          key: `L${++this.loads}`,
        }
      : null;
    this.reindex();
    this.live = designOf(this.root);
    this.clones = [];
    this.contacts.clear();
    this.bumps.clear();
    this.attempts.clear();
    this.checking.clear();
    this.submitting.clear();
    this.scene = { key: "", within: "", root: this.root!, ids: new Map() };
    this.instances = new Map([["", this.scene]]);
    this.host.changed?.();
    this.startScripts(this.scene, "quiet");
    this.host.rewired?.();
    if (!this.root || this.problems.length) return false;
    this.placeSpawn();
    this.timers = timersIn(this.root, "");
    // Run now, so they've placed everything before the first frame's touches.
    for (const entry of this.entries)
      // A node that isn't enabled starts once it is.
      if (this.offEntry(entry)) entry.runtime.begin("started");
      else this.nudge(entry.runtime, () => entry.runtime.begin("started"));
    if (this.levelShowing) this.subsceneStarted();
    return true;
  }

  private offEntry = ({ node, instance }: Entry) => this.off(node.id, instance.key);

  private subsceneStarted() {
    for (const entry of this.allEntries)
      if (!this.offEntry(entry))
        this.nudge(entry.runtime, () => entry.runtime.begin("subsceneStarted"));
  }

  private get levelsNode(): SceneNode | undefined {
    return this.level ? nodeIn(this.playing?.root ?? null, this.level.levelsId) : undefined;
  }

  private get levelShowing(): boolean {
    const node = this.level && this.nodeAt(this.level.levelsId);
    return !!node?.children.length;
  }

  /** Which subscene is showing, from 1, how many there are, and its name; 0, 0 and "" without a Subscenes node. */
  get subsceneInfo(): { number: number; count: number; name: string } {
    const levels = this.levelsNode;
    if (!this.level || !levels) return { number: 0, count: 0, name: "" };
    const ids = subsceneIds(this.project, levels);
    const name = findScene(this.project, ids[this.level.index] ?? "")?.name ?? "";
    return { number: this.level.index + 1, count: ids.length, name };
  }

  /** Like changeScene, the level changes once the current step finishes. */
  switchSubscene(to: SubsceneMove, transition?: string) {
    if (!this.levelsNode) return this.host.info("There's no Subscenes node in this scene.");
    this.pendingSubscene = to;
    this.pendingTransition = transition;
  }

  private settleSubscene() {
    const to = this.pendingSubscene;
    const levels = this.levelsNode;
    const transition = this.pendingTransition;
    this.pendingSubscene = null;
    this.pendingTransition = undefined;
    if (to === null || !this.level || !levels) return;
    const count = subsceneIds(this.project, levels).length;
    let index = this.level.index;
    if (to === "next") {
      if (index + 1 >= count)
        return this.host.info("This is the last subscene, so next subscene does nothing.");
      index++;
    } else if (typeof to === "number") {
      if (!Number.isInteger(to) || to < 1 || to > count)
        return this.host.info(`There's no subscene ${to}. They go from 1 to ${count}.`);
      index = to - 1;
    } else if (typeof to === "string" && to !== "restart") {
      const ids = subsceneIds(this.project, levels);
      const found = ids.findIndex((id) => findScene(this.project, id)?.name === to);
      if (found < 0) return this.host.info(`There's no subscene named ${to} here.`);
      index = found;
    }
    devLog("page", `Subscene ${index + 1}`);
    this.announce(
      this.live[levels.id] ?? propsOf(levels),
      levels.id,
      index < this.level.index ? -1 : 1,
      transition,
    );
    const level = { ...this.level, index, key: `L${++this.loads}` };
    this.retree(() => (this.level = level));
    this.subsceneChanged = true;
    this.placeSpawn();
    // Run them now, before the new level draws, so the player is already on its spawn.
    this.subsceneStarted();
    this.view = null;
    this.host.changed?.();
  }

  /** Takes in a change to the running tree (a level or a spawn): what's gone stops, what's new starts. */
  private retree(change: () => void) {
    const before = this.root;
    change();
    const after = this.root;
    const old = new Set(allNodes(before).map((n) => n.id));
    const nodes = allNodes(after);
    const now = new Set(nodes.map((n) => n.id));
    // What held these copies is gone, like a subpage that was left.
    if (this.spawned.some((s) => s.within !== undefined && !now.has(s.node.id)))
      this.spawned = this.spawned.filter((s) => s.within === undefined || now.has(s.node.id));
    this.clones = this.clones.filter((c) => now.has(c.of));
    const keys = new Set(this.clones.map((c) => c.key));
    const live: LiveProps = {};
    for (const [id, props] of Object.entries(this.live)) {
      const [base, key] = id.split("~");
      if (now.has(base!) && (!key || keys.has(key))) live[id] = props;
    }
    const added = nodes.filter((n) => !old.has(n.id));
    for (const node of added) live[node.id] = propsOf(node);
    this.live = live;
    for (const id of this.copies.keys()) if (!(id in live)) this.copies.delete(id);
    this.timers = [
      ...this.timers.filter((t) => now.has(t.node.id)),
      ...added.filter((n) => n.type === "Timer").flatMap((n) => timersIn(n, "")),
    ];
    this.reindex();
    this.reconcile();
    this.host.changed?.();
  }

  /** Puts where the level's Spawn node is in the Levels node's `spawn` (kept as spawnX and spawnY). */
  private placeSpawn() {
    const levels = this.level && this.nodeAt(this.level.levelsId);
    const level = levels?.children[0];
    if (!levels || !level || levels.type !== "Subscenes") return;
    const path: SceneNode[] = [];
    const find = (node: SceneNode): boolean => {
      path.push(node);
      if (node.name === "Spawn" || node.children.some(find)) return true;
      path.pop();
      return false;
    };
    if (!find(level)) return;
    const at = (n: SceneNode, prop: string) =>
      Number(this.live[n.id]?.[prop] ?? n.props[prop]) || 0;
    const p = this.live[levels.id] ?? propsOf(levels);
    const x = path.reduce((sum, n) => sum + at(n, "x"), Number(p.x) || 0);
    const y = path.reduce((sum, n) => sum + at(n, "y"), Number(p.y) || 0);
    this.live = { ...this.live, [levels.id]: { ...p, spawnX: x, spawnY: y } };
    this.host.changed?.();
  }

  /** Places a copy of a scene at the top of the showing scene, or inside a node; its scripts start. */
  private spawn(
    from: SceneNode,
    name: string,
    at: { x: number; y: number } | { within: string },
    values: Record<string, Value>,
  ) {
    const scene = this.project.scenes.find((s) => s.name === name);
    const root = this.playing?.root;
    if (!scene?.root || !root) return this.host.info(`There's no scene named ${name}.`);
    if (scene.id === this.playing?.id)
      return this.host.error(from, "", `${name} can't spawn a copy of itself.`);
    if (!this.host.unlimited && this.spawned.length >= MAX_CLONES)
      return this.host.error(from, "", `There can be at most ${MAX_CLONES} spawned at once.`);
    const within = "within" in at ? this.nodeAt(at.within) : undefined;
    if ("within" in at && !within)
      return this.host.error(from, "", `The node to spawn ${name} in is gone.`);
    if (within && !specOf(within).canHaveChildren)
      return this.host.error(from, "", `A ${within.type} can't hold ${name}.`);
    const node: SceneNode = {
      id: `${root.id}/spawn${++this.loads}`,
      type: scene.root.type,
      name: scene.name,
      props: { ...scene.root.props, ...("x" in at && at) },
      overrides: "x" in at ? ["x", "y"] : [],
      instance: scene.id,
      ...(scene.root.unpickable && { unpickable: true }),
      fields: this.startValues(scene.root, values),
      children: [],
    };
    const by = this.expanded.placed.get(from.id)?.scope;
    const made: Spawned = { node, ...(within && { within: within.id }), ...(by && { by }) };
    const entries = this.grow(made);
    // A plain spawn starts on the next frame, so what the script sets after it is there in time.
    if (within || Object.keys(values).length) this.startSpawned(entries);
    if (!this.batching) this.flush();
  }

  /** Whether scripts of a clone run on this node too, so one copy more means more scripts than its own. */
  private isCloned(nodeId: string) {
    if (!this.clones.length) return false;
    const cloned = new Set(this.clones.map((c) => c.of));
    const { parentOf } = indexOf(this.root!);
    for (let id: string | undefined = nodeId; id !== undefined; id = parentOf.get(id))
      if (cloned.has(id)) return true;
    return false;
  }

  /** The live props to add to or remove from: in place inside a step, as `flush` sends a new object. */
  private liveToChange() {
    if (!this.batching) {
      const groups = liveIdsByNode(this.live);
      this.live = { ...this.live };
      liveGroups.set(this.live, groups);
    }
    this.grew = true;
    return this.live;
  }

  /** Puts a changed tree in place of the expanded one, without expanding everything again. */
  private regrow(root: SceneNode, placed: Expanded["placed"], spawned: Spawned[]) {
    const { from, project, level } = this.current;
    this.spawned = spawned;
    this.built = { from, project, level, spawned, expanded: { root, placed }, ownsPlaced: true };
    this.scene.root = root;
  }

  /** The placed nodes, safe to change: the first ones are shared with whatever else shows the scene. */
  private ownPlaced() {
    const { placed } = this.expanded;
    return this.current.ownsPlaced ? placed : new Map(placed);
  }

  /** Adds one copy to the running tree and gives back its scripts, ready to start. */
  private grow(made: Spawned): Entry[] {
    const spawned = [...this.spawned, made];
    const root = this.root!;
    const parent = made.within ?? root.id;
    if (this.stale || this.isCloned(parent)) {
      this.retree(() => (this.spawned = spawned));
      const { id } = made.node;
      return this.entries.filter(({ node }) => node.id === id || node.id.startsWith(`${id}/`));
    }
    const placed = this.ownPlaced();
    const copy = expandCopy(this.project, made.node, parent, placed);
    // Copies at the top come before those spawned in the root itself.
    const after =
      made.within === undefined ? spawned.filter((s) => s.within === root.id).length : 0;
    const grown = withChildren(root, parent, (c) => c.toSpliced(c.length - after, 0, copy));
    const nodes: SceneNode[] = [];
    const index = indexOf(grown);
    index.parentOf.set(copy.id, parent);
    addToIndex(index, copy, nodes);
    this.regrow(grown, placed, spawned);

    const live = this.liveToChange();
    const groups = liveIdsByNode(live);
    for (const node of nodes) {
      live[node.id] = propsOf(node);
      groups.set(node.id, [node.id]);
    }
    const timers = nodes.filter((n) => n.type === "Timer").flatMap((n) => timersIn(n, ""));
    if (timers.length) this.timers = [...this.timers, ...timers];

    const entries = nodes.flatMap((node) =>
      this.scriptsOn(node).map(({ script, base, owner }) => {
        const shape = this.shapeOf(node, script.id, owner, base);
        const entry = this.makeEntry(node, script.id, script.program, this.scene, shape, base);
        if (!entry.problems)
          entry.runtime.restart(liveRestarts(undefined, script.program, "started"));
        return entry;
      }),
    );
    if (!entries.length) return entries;
    this.list = [...this.list, ...entries];
    this.unordered = true;
    if (this.entriesByNode)
      for (const entry of entries) addTo(this.entriesByNode, entry.node.id, entry);
    this.rewire = true;
    return entries;
  }

  /** Takes copies that are all in one node out of the running tree, with everything in them. */
  private prune(parent: string, copies: ReadonlySet<string>) {
    if (!copies.size) return;
    const root = this.root!;
    const { byId, parentOf } = indexOf(root);
    const gone = new Set(
      [...copies].flatMap((id) => allNodes(byId.get(id) ?? null).map((n) => n.id)),
    );
    const spawned = this.spawned.filter((s) => !gone.has(s.node.id));
    if (this.stale || this.isCloned(parent) || this.clones.some((c) => gone.has(c.of)))
      return this.retree(() => (this.spawned = spawned));
    const placed = this.ownPlaced();
    const pruned = withChildren(root, parent, (c) => c.filter((n) => !copies.has(n.id)));
    const live = this.liveToChange();
    const groups = liveIdsByNode(live);
    for (const id of gone) {
      byId.delete(id);
      parentOf.delete(id);
      placed.delete(id);
      this.pickable.delete(id);
      groups.delete(id);
      this.copies.delete(id);
      delete live[id];
    }
    this.regrow(pruned, placed, spawned);
    if (this.timers.some((t) => gone.has(t.node.id)))
      this.timers = this.timers.filter((t) => !gone.has(t.node.id));
    const stopped = [...gone].flatMap((id) => this.entriesOn(id));
    if (!stopped.length) return;
    this.list = this.list.filter((e) => !gone.has(e.node.id));
    for (const id of gone) this.entriesByNode?.delete(id);
    for (const { runtime } of stopped) runtime.stop();
    this.rewire = true;
  }

  /** What `spawn` sets, by the script on the prefab's root that has the variable. */
  private startValues(root: SceneNode, values: Record<string, Value>): SceneNode["fields"] {
    const given = new Map(Object.entries(values).map(([name, v]) => [codeName(name), v]));
    return Object.fromEntries(
      scriptsOf(this.project, root).map((script) => [
        script.id,
        Object.fromEntries(
          [...publicFields(script.program), ...publicData(script.program)]
            .filter((f) => given.has(codeName(f.name)))
            .map((f) => [f.name, given.get(codeName(f.name)) as FieldValue]),
        ),
      ]),
    );
  }

  // Its start scripts run now, so it never shows how the prefab looks before them.
  private startSpawned(entries: Entry[]) {
    if (this.spawnDepth >= MAX_SPAWN_DEPTH) return;
    if (entries.length) this.host.spawned?.();
    this.spawnDepth++;
    this.batching++;
    try {
      for (const { node, runtime, problems, instance } of entries)
        if (!problems && !this.stopped(node.id, instance.key)) runtime.tick(0);
    } finally {
      this.batching--;
      this.spawnDepth--;
    }
  }

  private removeSpawned(id: string) {
    const found = this.spawned.find((s) => s.node.id === id);
    if (found) this.prune(found.within ?? this.root!.id, new Set([id]));
    if (!this.batching) this.flush();
  }

  private clear(id: string) {
    this.prune(id, new Set(this.spawned.filter((s) => s.within === id).map((s) => s.node.id)));
    if (!this.batching) this.flush();
  }

  /** Whether the node a script on `node` calls `name` is a placed copy of the scene called `scene`. */
  private isAt(node: SceneNode, name: string, scene: string): boolean {
    const target = this.project.scenes.find((s) => s.name === scene);
    if (!target) return false;
    const id = name === SELF ? node.id : this.resolveName(node, name);
    const found = id ? this.nodeAt(id) : undefined;
    if (found) return found.instance === target.id;
    // Touched nodes inside levels and spawned copies go by name only.
    return nodesOf(this.root).some((n) => n.name === name && n.instance === target.id);
  }

  /** Like Godot's change_scene: the switch happens once the current step finishes. */
  changeScene(name: string, transition?: string) {
    this.pendingScene = name;
    this.pendingTransition = transition;
  }

  private settle() {
    if (this.pendingScene === null) return this.ticking ? undefined : this.settleSubscene();
    // A start script can send you on (no name yet: Welcome), so follow it, but not around a loop.
    for (let hops = 0; hops < 8 && this.pendingScene !== null; hops++) {
      const name = this.pendingScene;
      const transition = this.pendingTransition;
      this.pendingSubscene = null;
      this.pendingScene = null;
      this.pendingTransition = undefined;
      const next = this.project.scenes.find((s) => s.name === name);
      if (!next) return this.host.info(`There's no page or scene named ${name}.`);
      const top = topScene(this.project, next);
      if (top.root && sceneKind(top) === "2d")
        this.announce(settingsOf(SCENE_SETTINGS["2d"], top.settings), "", 1, transition);
      devLog("page", `Changed to ${name}`);
      // A subscene starts its scene showing it (ADR 0028).
      if (!this.startAt(next.id))
        this.host.info(`${name} has problems, so its scripts can't run yet. See Problems.`);
      this.flush();
    }
  }

  private announce(
    p: Record<string, PropValue>,
    within: string,
    direction: 1 | -1,
    transition?: string,
  ) {
    const spec = transitionOf(transition ? { ...p, transition } : p);
    if (spec) this.host.transition?.({ ...spec, within, direction });
  }

  /** A sound whose scene changes: it stops, or plays on to its end without its node. */
  private leaveVoice(voice: string, v: { sceneOnly: boolean; left?: boolean }) {
    if (!v.sceneOnly) return void (v.left = true);
    this.audio.stop(voice);
    this.voices.delete(voice);
  }

  /** Stops everything: the scene's scripts and the autoloads. */
  dispose() {
    this.clearScene();
    this.stopAutoloads();
    this.audio.stopAll();
    this.voices.clear();
    this.volumes = {};
    this.busCache = null;
    this.syncedBuses = null;
    this.mixed = "";
  }

  private clearScene() {
    for (const entry of this.entries) entry.runtime.stop();
    this.entries = [];
    this.timers = [];
    this.view = null;
    this.paused = false;
    this.frozen = 0;
    this.stopShaking();
    this.focused = null;
    for (const [voice, v] of this.voices) this.leaveVoice(voice, v);
    this.heardAudio.clear();
    this.animations.clear();
    this.copies.clear();
  }

  private get audio(): AudioHost {
    return this.host.audio ?? silentAudio;
  }

  /** Its process, or the first one set on a node it's inside, as in Godot; the root's inherit is pausable. */
  private processOf(nodeId: string): string {
    const root = this.root;
    const node = this.nodeAt(nodeId);
    if (!node || !root) return "pausable";
    const { byId, parentOf } = indexOf(root);
    for (let id: string | undefined = nodeId; id !== undefined; id = parentOf.get(id)) {
      const mode = String(this.live[id]?.process ?? byId.get(id)!.props.process ?? "inherit");
      if (mode !== "inherit") return mode;
    }
    return "pausable";
  }

  /** Whether it, or a node it's in, isn't enabled. */
  private off(nodeId: string, group = "") {
    if (!this.root) return false;
    const { byId, parentOf } = indexOf(this.root);
    if (!byId.has(nodeId)) return false;
    for (let id: string | undefined = nodeId; id !== undefined; id = parentOf.get(id))
      if ((this.live[this.liveIdIn(group, id)] ?? byId.get(id)!.props).enabled === false)
        return true;
    return false;
  }

  private stopped(nodeId: string, group = "") {
    if (this.off(nodeId, group)) return true;
    const mode = this.processOf(nodeId);
    if (mode === "always") return false;
    if (mode === "whenPaused") return !this.paused;
    return mode === "disabled" || this.paused;
  }

  setPaused(paused: boolean) {
    if (this.paused === paused) return;
    this.paused = paused;
    devLog("page", paused ? "Paused" : "Resumed");
    const voices = [...this.voices].map(([v, { owner }]) => ({
      v,
      mode: this.processOf(owner.split("~")[0]!),
      stopped: this.stopped(owner.split("~")[0]!, owner.split("~")[1]),
    }));
    const held = new Set(voices.filter((x) => x.stopped).map((x) => x.v));
    const going = new Set(voices.filter((x) => !x.stopped).map((x) => x.v));
    // whenPaused voices go the other way, so they need the second call.
    const flips = voices.some((x) => x.mode === "whenPaused");
    if (paused || flips) this.audio.pause(true, going);
    if (!paused || flips) this.audio.pause(false, held);
    this.host.changed?.();
  }

  /** Sends the mixer's levels on, autoplays sounds of nodes just come in, and stops those of nodes gone. */
  private syncAudio() {
    const buses = this.buses();
    if (buses !== this.syncedBuses) {
      this.syncedBuses = buses;
      const levels = busLevels(buses);
      const outputs = busOutputs(buses);
      const mixed = buses
        .map((b) => `${b.name}:${levels.get(b.name)}>${outputs.get(b.name)}/${effectsKey(b)}`)
        .join("|");
      if (mixed !== this.mixed) {
        this.mixed = mixed;
        for (const b of buses) {
          this.audio.routeBus?.(b.name, outputs.get(b.name) ?? "");
          this.audio.busVolume(b.name, levels.get(b.name) ?? 100);
          this.audio.busEffects?.(b.name, busEffects(b));
        }
      }
    }
    const present = new Set<string>();
    for (const player of kindsOf(this.root).audio)
      for (const id of this.liveIdsOf(player.id)) {
        if (this.off(player.id, id.split("~")[1])) continue;
        present.add(id);
        if (this.heardAudio.has(id)) continue;
        this.heardAudio.add(id);
        if (this.stopped(player.id)) continue;
        for (const item of soundItems(this.live[id]!["audio.sounds"]))
          if (item.autoplay) this.playSound(id, item.name);
      }
    for (const [voice, v] of this.voices)
      if (!v.left && !present.has(v.owner)) {
        if (this.subsceneChanged) this.leaveVoice(voice, v);
        else {
          this.audio.stop(voice);
          this.voices.delete(voice);
        }
      }
    this.subsceneChanged = false;
    for (const id of this.heardAudio) if (!present.has(id)) this.heardAudio.delete(id);
  }

  /** Starts one of a node's sounds by name, from the start if it's already playing (unless it overlaps). */
  playSound(liveId: string, name: string): (() => boolean) | undefined {
    const [nodeId, group = ""] = liveId.split("~");
    const found = this.nodeAt(nodeId!);
    const value = this.live[liveId]?.["audio.sounds"] ?? found?.props["audio.sounds"];
    const item = soundItems(value).find((s) => s.name === name);
    if (!item) return undefined;
    if (!item.overlap) this.stopSound(liveId, name);
    if (!this.host.unlimited && this.voices.size >= MAX_VOICES) {
      if (found)
        this.host.error(found, "", `There can be at most ${MAX_VOICES} sounds playing at once.`);
      return () => false;
    }
    const voice = `${liveId}#sound:${name}#${++this.loads}`;
    this.voices.set(voice, { owner: liveId, name, sceneOnly: item.sceneOnly });
    const playing = () => this.voices.has(voice);
    // Silent speakers never say a sound ended, so nothing waits on them.
    if (!this.host.audio) {
      this.voices.delete(voice);
      return playing;
    }
    const { sound, intro, loop, volume, speed } = item;
    const bus = busFor(
      this.buses().map((b) => b.name),
      item.bus,
    );
    const send = (signal: string) =>
      found && this.emit(found.name, signal, [name], group, found.id);
    this.audio.play(
      voice,
      { sound, intro, loop, volume, speed, bus },
      () => {
        const left = this.voices.get(voice)?.left;
        // Its node is gone, and the new scene can have another with the same name.
        if (this.voices.delete(voice) && !left) send("finished");
      },
      () => {
        if (this.voices.has(voice) && !this.voices.get(voice)!.left) send("started");
      },
    );
    return playing;
  }

  /** Stops a node's sound by name, or all of its sounds. */
  stopSound(liveId: string, name?: string) {
    for (const [voice, v] of this.voices)
      if (v.owner === liveId && (name === undefined || v.name === name)) {
        this.audio.stop(voice);
        this.voices.delete(voice);
      }
  }

  /** How far a node's sound has played, in seconds: the copy started last when it overlaps. */
  soundTime(liveId: string, name: string): number {
    const voice = [...this.voices].findLast(([, v]) => v.owner === liveId && v.name === name)?.[0];
    return (voice && this.audio.time?.(voice)) || 0;
  }

  /** Stops every sound in the game. */
  stopAllSounds() {
    for (const voice of this.voices.keys()) this.audio.stop(voice);
    this.voices.clear();
  }

  // An edit in the Mixer while running is heard over what scripts set the bus to.
  private mixerEdited(before: Bus[], after: Bus[]) {
    this.busCache = null;
    for (const b of after) {
      const was = before.find((o) => o.name === b.name);
      const own = this.volumes[b.name];
      if (!was || !own) continue;
      if (was.volume !== b.volume) delete own.volume;
      if (was.mute !== b.mute) delete own.mute;
    }
  }

  /** The project's buses with what scripts changed until the game stops. */
  buses(): Bus[] {
    const { settings } = this.project;
    if (this.busCache?.settings !== settings)
      this.busCache = {
        settings,
        buses: projectBuses(settings).map((b) => ({ ...b, ...this.volumes[b.name] })),
      };
    return this.busCache.buses;
  }

  private busNamed(name: string): Bus {
    const found = this.buses().find((b) => b.name === name);
    if (found) return found;
    const names = this.buses().map((b) => b.name);
    throw new RangeError(`There's no bus named ${name}: use ${names.join(", ")}.`);
  }

  /** Sets a bus's volume, in percent, until the game stops. */
  setVolume(bus: string, percent: number) {
    this.busNamed(bus);
    this.volumes[bus] = { ...this.volumes[bus], volume: Math.max(0, percent) };
    this.busCache = null;
    this.syncAudio();
  }

  /** A bus's volume in percent, with what scripts set. */
  volumeOf(bus: string): number {
    return this.busNamed(bus).volume;
  }

  /** Mutes or unmutes a bus until the game stops. */
  setBusMuted(bus: string, muted: boolean) {
    this.busNamed(bus);
    this.volumes[bus] = { ...this.volumes[bus], mute: muted };
    this.busCache = null;
    this.syncAudio();
  }

  busMuted(bus: string): boolean {
    return this.busNamed(bus).mute;
  }

  /**
   * Moves every animating Sprite's `step` on and sends its animation events (ADR 0042).
   * Clocks stay here; a Sprite's props change only when what it shows does.
   */
  private animate(dt: number) {
    for (const sprite of kindsOf(this.root).animated) {
      const { anims, drawn } = spriteClips(sprite);
      for (const id of this.liveIdsOf(sprite.id)) {
        if (this.stopped(sprite.id, id.split("~")[1])) continue;
        const p = this.live[id]!;
        const name = String(p.animation ?? "");
        const anim = name ? anims.find((c) => c.name === name) : undefined;
        if (!anim) {
          this.animations.delete(id);
          continue;
        }
        const group = id.split("~")[1] ?? "";
        const send = (event: string, from: string) =>
          this.emit(sprite.name, "animationEvent", [event, from], group, sprite.id);
        const { times, loop, length, events } = clipOf(anim);
        let state = this.animations.get(id);
        const starting = !state || state.name !== name;
        let from = state?.time ?? 0;
        if (!state || starting) {
          state = { name, time: 0, step: 0, done: false, overlayTime: state?.overlayTime ?? 0 };
          this.animations.set(id, state);
          if (p.step !== 0) this.setProp(id, "step", 0);
          from = -1;
        } else if (p.step !== state.step) {
          // A script set step: the animation carries on from that frame.
          const step = Math.max(0, Math.min(times.length - 1, Math.floor(Number(p.step) || 0)));
          state.time = times[step] ?? 0;
          state.step = step;
          state.done = false;
          from = state.time;
        } else if (!state.done) state.time += dt;
        const at = playhead(state.time, length, loop);
        if (times.length && !starting && !state.done) {
          const step = Math.min(times.length - 1, frameAt(times, at.time));
          state.step = step;
          if (p.step !== step) this.setProp(id, "step", step);
        }
        const before = state.overlayTime || -1;
        state.overlayTime += dt;
        const shown = shownAt(drawn, name, at.time, state.overlayTime);
        if (p[SHOWN] !== shown) this.setProp(id, SHOWN, shown);
        if (!state.done)
          for (const e of eventsBetween(events, from, state.time, length, loop)) send(e.name, name);
        for (const over of anims) {
          if (over === anim) continue;
          const clip = clipOf(over);
          if (!clip.events.length || !clip.over.includes(name)) continue;
          for (const e of eventsBetween(
            clip.events,
            before,
            state.overlayTime,
            clip.length,
            clip.loop,
          ))
            send(e.name, over.name);
        }
        if (at.done && !starting && !state.done) {
          state.done = true;
          this.emit(sprite.name, "animationFinished", [], group, sprite.id);
        }
      }
    }
  }

  /** How big a node is drawn with everything inside it, in game pixels. */
  measure(nodeId: string, group: string): { width: number; height: number } {
    const node = this.nodeAt(nodeId);
    if (!node) return { width: 0, height: 0 };
    let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
    const visit = (n: SceneNode, ox: number, oy: number) => {
      const p = this.live[this.liveIdIn(group, n.id)] ?? propsOf(n);
      const twoD = isA(n.type, "Node2D");
      const sx = twoD ? Math.abs(Number(p.scaleX ?? 1)) : 1;
      const sy = twoD ? Math.abs(Number(p.scaleY ?? 1)) : 1;
      const x = twoD && n !== node ? ox + (Number(p.x) || 0) : ox;
      const y = twoD && n !== node ? oy + (Number(p.y) || 0) : oy;
      let w = 0;
      let h = 0;
      if (n.type === "Shape2D" || n.type === "Mask2D")
        [w, h] = [Number(p.width) || 0, Number(p.height) || 0];
      else if (n.type === "Sprite") w = h = Number(p.size) || 0;
      else if (n.type === "Text2D") {
        const size = Number(p.size) || 0;
        const lines = String(p.text ?? "").split("\n");
        w = Math.max(...lines.map((l) => l.length)) * size * 0.55;
        h = lines.length * size * 1.2;
      }
      if (w || h) {
        const a = anchorPoint(p.anchor);
        left = Math.min(left, x - a.x * w * sx);
        top = Math.min(top, y - a.y * h * sy);
        right = Math.max(right, x + (1 - a.x) * w * sx);
        bottom = Math.max(bottom, y + (1 - a.y) * h * sy);
      }
      // What a mask's children draw past its shape doesn't show.
      if (n.type !== "Mask2D") for (const c of n.children) visit(c, x, y);
    };
    visit(node, 0, 0);
    if (right < left) return { width: 0, height: 0 };
    return { width: right - left, height: bottom - top };
  }

  /** Clones of the showing scene's node with this name, alive now. */
  cloneCount(name: string): number {
    const ids = new Set<string>();
    const visit = (node: SceneNode) => {
      if (node.name === name) ids.add(node.id);
      node.children.forEach(visit);
    };
    if (this.root) visit(this.root);
    return this.clones.filter((c) => ids.has(c.of)).length;
  }

  idOf(name: string): string | undefined {
    return this.byName.get(name);
  }

  /** A node inside a placed scene, by its name there: the first one, in page order. */
  placedIdOf(name: string): string | undefined {
    return nodesOf(this.root).find((n) => isInsideInstance(n.id) && n.name === name)?.id;
  }

  prop(liveId: string, prop: string): PropValue | undefined {
    return this.live[liveId]?.[prop];
  }

  setProp(liveId: string, prop: string, value: PropValue) {
    const was = this.live[liveId];
    if (!was) return;
    // A list can change in place, so setting the same one still redraws.
    if (Object.is(was[prop], value) && (value === null || typeof value !== "object")) return;
    // A new animation starts at its first frame in the same change, so no frame shows out of step.
    const restart = prop === "animation" && value !== was.animation && "step" in was;
    const next = { ...was, [prop]: value, ...(restart && { step: 0 }) };
    // Inside a frame, every change goes out together when it ends.
    if (this.batching) {
      this.live[liveId] = next;
      this.touched.add(liveId);
      return;
    }
    this.live = { ...this.live, [liveId]: next };
    this.host.changed?.();
  }

  /** A person changed a box: it takes the value, sends its signal, then runs change checks. */
  input(
    node: string,
    prop: string,
    value: PropValue,
    signal = "changed",
    group = "",
    nodeId?: string,
  ) {
    const found = nodeId ? this.nodeAt(nodeId) : this.nodeNamed(node);
    if (!found) return;
    this.setProp(this.liveIdIn(group, found.id), prop, value);
    this.emit(node, signal, [value as Value], group, found.id);
    if (isBox(found)) this.validate(found, group, "change");
  }

  /** A person checked or unchecked a List's row: its `checked` follows, then `itemToggled`. */
  toggleItem(node: string, index: number, checked: boolean, group = "", nodeId?: string) {
    const found = nodeId ? this.nodeAt(nodeId) : this.nodeNamed(node);
    if (!found) return;
    const liveId = this.liveIdIn(group, found.id);
    const was = this.live[liveId]?.checked;
    const next: unknown[] = Array.isArray(was) ? [...was] : [];
    while (next.length <= index) next.push(false);
    next[index] = checked;
    this.setProp(liveId, "checked", next as PropValue);
    this.emit(node, "itemToggled", [index, checked], group, found.id);
  }

  /** A box lost focus: runs its blur checks. */
  blur(node: string, group = "", nodeId?: string) {
    const found = nodeId ? this.nodeAt(nodeId) : this.nodeNamed(node);
    if (found && isBox(found)) this.validate(found, group, "blur");
  }

  /** The player picked up (or let go of) a Draggable node; it stops moving on its own while held. */
  hold(liveId: string, held: boolean) {
    if (!held) this.held.delete(liveId);
    else {
      this.held.add(liveId);
      const p = this.live[liveId];
      if (p && VELOCITY_X in p) this.setProp(liveId, VELOCITY_X, 0);
      if (p && VELOCITY_Y in p) this.setProp(liveId, VELOCITY_Y, 0);
    }
  }

  /** A person pressed a button. A SubmitButton also submits its Form. */
  press(node: string, group = "", nodeId?: string) {
    this.emit(node, "pressed", [], group, nodeId);
    const found = nodeId ? this.nodeAt(nodeId) : this.nodeNamed(node);
    if (found && isA(found.type, "SubmitButton")) this.submitFrom(found, group);
  }

  /**
   * The keyboard focus moved onto a control, or off it, like Godot's focus_entered and
   * focus_exited. Its `hasFocus` follows, and the view moves the page's focus to match.
   */
  focus(node: string, group = "", on = true, nodeId?: string) {
    const id = nodeId ?? this.byName.get(node);
    if (!id) return;
    const liveId = this.liveIdIn(group, id);
    const was = this.focused;
    if (!on) {
      if (was?.liveId === liveId) this.moveFocus(null);
      else if (this.live[liveId]?.hasFocus) this.setProp(liveId, "hasFocus", false);
      return;
    }
    if (was?.liveId !== liveId) this.moveFocus({ liveId, name: node, group, nodeId: id });
  }

  private moveFocus(to: AppSession["focused"]) {
    const was = this.focused;
    this.focused = to;
    const mark = (liveId: string, on: boolean) => {
      const p = this.live[liveId];
      if (p && p.hasFocus !== on) this.live = { ...this.live, [liveId]: { ...p, hasFocus: on } };
    };
    if (was) mark(was.liveId, false);
    if (to) mark(to.liveId, true);
    this.host.changed?.();
    if (was) this.emit(was.name, "unfocused", [], was.group, was.nodeId);
    if (to) this.emit(to.name, "focused", [], to.group, to.nodeId);
  }

  /** A pointer went down on, or let go of, a button. */
  pointer(node: string, phase: "down" | "up", group = "") {
    this.emit(node, phase, [], group);
  }

  /** A person pressed Enter in a box. Inside a Form, that submits it. */
  enter(node: string, group = "", nodeId?: string) {
    const found = nodeId ? this.nodeAt(nodeId) : this.nodeNamed(node);
    if (!found) return;
    const text = String(this.live[this.liveIdIn(group, found.id)]?.value ?? "");
    this.emit(node, "submitted", [text], group, found.id);
    this.submitFrom(found, group);
  }

  /**
   * Runs every check on every box in the Form, then sends `submitted` if they all pass.
   * Returns the names of the boxes with a problem.
   */
  submit(form: string, group = "", nodeId?: string): string[] {
    const found = nodeId ? this.nodeAt(nodeId) : this.nodeNamed(form);
    if (found?.type !== "Form") return [];
    const key = `${group}|${found.id}`;
    this.attempts.set(key, (this.attempts.get(key) ?? 0) + 1);
    const boxes = allNodes(found).filter(isBox);
    const failed = boxes.filter((box) => this.validate(box, group, "submit"));
    if (failed.length) {
      this.submitting.delete(key);
      return failed.map((n) => n.name);
    }
    if (boxes.some((box) => this.checking.has(this.liveIdIn(group, box.id))))
      this.submitting.set(key, { form: found.id, group });
    else this.sendSubmitted(found, group);
    return [];
  }

  private sendSubmitted(form: SceneNode, group: string) {
    this.submitting.delete(`${group}|${form.id}`);
    this.emit(form.name, "submitted", [], group, form.id);
    if (this.live[this.liveIdIn(group, form.id)]?.clearOnSubmit) this.reset(form, group);
  }

  private stopChecking(liveId: string) {
    const check = this.checking.get(liveId);
    if (!check) return;
    this.checking.delete(liveId);
    for (const script of check.scripts) script.cancel();
    if (this.live[check.field]) this.setProp(check.field, "validator.checking", false);
  }

  /** Shows what the custom checks that just finished found, and submits the Forms that waited on them. */
  private finishChecks() {
    for (const [liveId, { field, form, scripts }] of this.checking) {
      const states = scripts.map((s) => s.state());
      if (states.includes("going")) continue;
      this.stopChecking(liveId);
      // A script stopped by an edit or an error never said, so nothing is submitted on its word.
      if (states.includes("stopped")) {
        if (form) this.submitting.delete(form);
      } else if (this.live[liveId]) this.setProp(liveId, "error", this.verdict(field));
    }
    for (const [key, { form, group }] of this.submitting) {
      const found = this.nodeAt(form);
      const boxes = found ? allNodes(found).filter(isBox) : [];
      const ids = boxes.map((box) => this.liveIdIn(group, box.id));
      if (ids.some((id) => this.checking.has(id))) continue;
      this.submitting.delete(key);
      if (found && !ids.some((id) => this.live[id]?.error)) this.sendSubmitted(found, group);
    }
  }

  private verdict(field: string): string {
    const rules = modifierValues(this.live[field] ?? {}, "Validator");
    return rules.valid === false ? String(rules.message ?? "") || "This doesn't look right." : "";
  }

  /** Puts a Form's boxes back to their designed values and forgets that it was submitted. */
  private reset(form: SceneNode, group: string) {
    this.submitting.delete(`${group}|${form.id}`);
    for (const box of allNodes(form).filter(isBox)) {
      const liveId = this.liveIdIn(group, box.id);
      this.stopChecking(liveId);
      const prop = valueProp(box);
      const design =
        box.props[prop] ?? nodeSpec(box.type).props.find((p) => p.name === prop)?.default;
      this.live = {
        ...this.live,
        [liveId]: { ...this.live[liveId], [prop]: copyValue(design ?? ""), error: "" },
      };
    }
    this.attempts.set(`${group}|${form.id}`, 0);
    this.host.changed?.();
  }

  private callMethod(nodeId: string, method: string, group: string, args: readonly Value[] = []) {
    const found = this.nodeAt(nodeId);
    if (!found) return;
    if (method === "clear") this.clear(nodeId);
    else if (method === "submit" && found.type === "Form") this.submit(found.name, group, found.id);
    else if (method === "reset" && found.type === "Form") this.reset(found, group);
    else if (method === "validate" && isBox(found)) this.validate(found, group, "submit");
    else if (method === "grabFocus" && isA(found.type, "Control"))
      this.focus(found.name, group, true, found.id);
    else if (method === "shake" && found.type === "Camera2D")
      this.shakeCamera(found.id, Number(args[0]), Number(args[1]));
  }

  /**
   * TanStack Form's pipeline: the box's `required`, then its Field's Validator. Submit always
   * checks; edits and focus changes check when the Validator asks for it. The first problem wins.
   */
  private validate(box: SceneNode, group: string, trigger: "change" | "blur" | "submit"): string {
    const root = this.root;
    const liveId = this.liveIdIn(group, box.id);
    const props = this.live[liveId];
    if (!props) return "";
    const value = props[valueProp(box)];
    const form = ancestors(root, box).find((n) => n.type === "Form");
    const formKey = form && `${group}|${form.id}`;
    const attempted = formKey ? (this.attempts.get(formKey) ?? 0) > 0 : true;
    if (trigger === "change") {
      this.stopChecking(liveId);
      if (formKey) this.submitting.delete(formKey);
    } else if (this.checking.get(liveId)?.text === this.text(value)) return "";
    const field = ancestors(root, box).find(
      (n) => n.type === "Field" && modifiersOf(n).includes("Validator"),
    );
    const fieldId = field && this.liveIdIn(group, field.id);
    const rules = field
      ? modifierValues(this.live[fieldId!] ?? field.props, "Validator")
      : undefined;
    if (trigger !== "submit") {
      const on = rules?.checkOn ?? "change";
      const waiting = (rules?.afterFirstSubmit ?? true) && !attempted;
      if (on !== trigger || waiting) {
        // An edit that doesn't check clears the old problem, like typing over it.
        if (trigger === "blur") return String(props.error ?? "");
        if (props.error) this.setProp(liveId, "error", "");
        return "";
      }
    }
    this.stopChecking(liveId);
    const empty = typeof value === "boolean" ? !value : !this.text(value).trim();
    const error =
      props.required && empty
        ? "Fill this in."
        : rules && field
          ? this.check(rules, value, fieldId!, field.name, group, liveId, formKey)
          : "";
    if ((props.error ?? "") !== error) this.setProp(liveId, "error", error);
    return error;
  }

  private text(value: PropValue | undefined) {
    return Array.isArray(value) ? value.join(", ") : String(value ?? "");
  }

  private check(
    rules: Record<string, PropValue>,
    value: PropValue | undefined,
    field: string,
    name: string,
    group: string,
    box: string,
    form: string | undefined,
  ): string {
    const text = this.text(value);
    const limit = (prop: string) =>
      rules[prop] === "" || rules[prop] === undefined ? undefined : Number(rules[prop]);
    const said = String(rules.message ?? "");
    const fail = (standard: string) => said || standard;
    const [minLength, maxLength, min, max] = ["minLength", "maxLength", "min", "max"].map(limit);
    if (minLength !== undefined && text.length < minLength)
      return fail(`Use at least ${plural(minLength, "character")}.`);
    if (maxLength !== undefined && text.length > maxLength)
      return fail(`Use at most ${plural(maxLength, "character")}.`);
    if (min !== undefined && Number(value) < min) return fail(`Use ${min} or more.`);
    if (max !== undefined && Number(value) > max) return fail(`Use ${max} or less.`);
    if (rules.email && text && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text))
      return fail("Enter an email address.");
    if (rules.pattern) {
      try {
        if (text && !new RegExp(`^(?:${String(rules.pattern)})$`).test(text))
          return fail("This doesn't look right.");
      } catch {
        // A pattern that isn't a valid regular expression checks nothing.
      }
    }
    if (rules.custom) {
      this.setProp(field, "validator.valid", true);
      const scripts = this.emit(name, "validating", [text], group);
      if (!scripts.some((s) => s.state() === "going")) return this.verdict(field);
      this.checking.set(box, { text, field, scripts, ...(form && { form }) });
      this.setProp(field, "validator.checking", true);
    }
    return "";
  }

  private flush() {
    if (!this.touched.size && !this.grew) return;
    const { rewire } = this;
    this.grew = this.rewire = false;
    const live = { ...this.live };
    for (const id of this.touched) if (live[id]) live[id] = { ...live[id] };
    this.touched.clear();
    const groups = liveGroups.get(this.live);
    if (groups) liveGroups.set(live, groups);
    this.live = live;
    this.host.changed?.();
    if (rewire) this.host.rewired?.();
  }

  private nodeNamed(name: string): SceneNode | undefined {
    const id = this.byName.get(name);
    return id ? this.nodeAt(id) : undefined;
  }

  private submitFrom(node: SceneNode, group: string) {
    const form = ancestors(this.root, node).find((n) => n.type === "Form");
    if (form) this.submit(form.name, group, form.id);
  }

  private liveIdIn(group: string, nodeId: string) {
    return liveIdOf(this.instances.get(group) ?? this.scene, nodeId);
  }

  /** A clone's own nodes send to that clone's scripts and those outside it, not to the original's. Inside a placed scene, a
   * node sends to that instance's scripts by the names they know, and its root to the scene too.
   * A copy's root is also heard by whoever listens to any copy of its scene. */
  emit(node: string, signal: string, args: Value[] = [], group = "", nodeId?: string): Handling[] {
    const started: Handling[] = [];
    const id = nodeId ?? this.byName.get(node);
    const { placed } = this.expanded;
    const from = id ? placed.get(id) : undefined;
    const sourceName = from && nodeIn(from.scene.root, from.sourceId)?.name;
    devLog(
      "signal",
      `${node}.${signal}(${args.map((a) => JSON.stringify(a)).join(", ")})`,
      group || undefined,
    );
    const isCopy = !!from && id === from.scope;
    const by = isCopy ? this.spawned.find((s) => s.node.id === id)?.by : undefined;
    const clone = group ? this.instances.get(group) : undefined;
    const outer = new Set<string>();
    for (let at = clone?.parent; at; at = at.parent) outer.add(at.key);
    const inClone = clone && new Set(allNodes(clone.root).map((n) => n.id));
    for (const entry of this.allEntries) {
      // Scripts around a clone hear it as they hear the original, but the original's own don't.
      if (
        entry.instance.key !== group &&
        !(outer.has(entry.instance.key) && !inClone!.has(entry.node.id))
      )
        continue;
      // A base's script hears only its own node, by the class's name.
      if (entry.base && (id ? entry.node.id !== id : node !== entry.node.name)) continue;
      const scope = placed.get(entry.node.id)?.scope;
      const outside = isCopy && scope === from.outer;
      const copyOf =
        !entry.base && isCopy && (outside || (by && scope === by)) ? from.scene : undefined;
      let heard: string | undefined = entry.base ?? node;
      if (!entry.base) {
        if (from && scope === from.scope) heard = isCopy ? from.rootName : (sourceName ?? node);
        else if (from ? !outside : scope) heard = undefined;
      }
      if (heard === undefined && !copyOf) continue;
      if (this.offEntry(entry)) continue;
      if (entry.problems)
        this.warn(
          entry,
          ({ event }) =>
            event.kind === "signal" &&
            event.signal === signal &&
            event.node === (fromCopies(event) ? copyOf?.name : heard),
        );
      else
        this.nudge(entry.runtime, () => {
          if (heard !== undefined) started.push(...entry.runtime.emit(heard, signal, args));
          if (copyOf)
            started.push(
              ...entry.runtime.emit(copyOf.name, signal, args, this.copyValue(id!, copyOf, group)),
            );
        });
    }
    if (!this.ticking) this.finishChecks();
    this.settle();
    return started;
  }

  fire(runtime: Runtime, scriptId: string) {
    this.nudge(runtime, () => runtime.fire(scriptId));
    this.settle();
  }

  // One script can change another's saved list in place, like a page adding to an Autoload's tasks.
  private saveChanges() {
    for (const { runtime } of this.autoloadEntries) runtime.saveChanges();
    for (const { runtime } of this.list) runtime.saveChanges();
  }

  // Something quick (most presses) finishes right away instead of a frame later.
  private nudge(runtime: Runtime, act: () => void) {
    const was = runtime.busy;
    if (!this.ticking && !this.batching) this.budget.refill();
    this.batching++;
    try {
      this.timed(runtime, undefined, false, () => {
        act();
        if (!was && runtime.busy) runtime.tick(0);
        else if (was) runtime.runFresh();
      });
      this.saveChanges();
    } finally {
      this.batching--;
    }
    this.flush();
  }

  get keys(): { key: string; up: boolean; fire: () => void }[] {
    return this.allEntries.flatMap(({ node, runtime, instance, problems }) =>
      (problems ? [] : runtime.keys).map(({ scriptId, key, up }) => ({
        key,
        up,
        fire: () => !this.stopped(node.id, instance.key) && this.fire(runtime, scriptId),
      })),
    );
  }

  /** Shakes a camera's view, less and less; a weaker shake doesn't cut a stronger one short. */
  private shakeCamera(id: string, strength: number, seconds: number) {
    const now = this.shaking;
    if (!(strength > 0 && seconds > 0)) {
      if (now?.id === id) this.stopShaking();
      return;
    }
    if (now?.id === id && (now.strength * now.left) / now.seconds > strength) return;
    this.shaking = { id, strength, seconds, left: seconds };
  }

  private stopShaking() {
    if (this.shaking) this.host.shake?.(0, 0);
    this.shaking = null;
  }

  private shake(dt: number) {
    const now = this.shaking;
    if (!now || this.paused) return;
    now.left -= dt;
    if (now.left <= 0) return this.stopShaking();
    // Only the camera the screen uses shows its shake.
    const seen = cameraView(this.root, (n) => this.live[n.id] ?? propsOf(n))?.id === now.id;
    const reach = seen ? (now.strength * now.left) / now.seconds : 0;
    const angle = Math.random() * Math.PI * 2;
    this.host.shake?.(Math.cos(angle) * reach, Math.sin(angle) * reach);
  }

  hitStop(seconds: number) {
    if (seconds > this.frozen) this.frozen = seconds;
  }

  tick(dt: number) {
    this.shake(dt);
    if (this.frozen > 0) {
      this.frozen -= dt;
      return;
    }
    this.budget.refill();
    this.ticking = true;
    this.batching++;
    try {
      this.frame(dt);
    } finally {
      this.ticking = false;
      this.batching--;
    }
    this.finishChecks();
    this.settle();
  }

  private frame(dt: number) {
    const began = this.host.unlimited ? undefined : this.host.now?.();
    for (const timer of this.timers) {
      if (this.stopped(timer.node.id, timer.group)) continue;
      timer.left -= dt;
      if (timer.left > 0) continue;
      this.emit(timer.node.name, "timeout", [], timer.group, timer.node.id);
      if (timer.node.props.repeat) timer.left += Math.max(0.05, Number(timer.node.props.seconds));
      else this.timers = this.timers.filter((t) => t !== timer);
    }
    // Physics and its touches go first, as in Godot, so this frame's scripts (a HUD) see them.
    this.step(dt);
    this.collide();
    this.settleSubscene();
    const slowest = this.tickScripts(dt);
    this.saveChanges();
    if (this.stale) this.reconcile();
    this.animate(dt);
    this.syncAudio();
    const moved = !this.paused && this.follow(dt);
    const quiet = !this.touched.size && !this.grew;
    this.flush();
    if (moved && quiet) this.host.changed?.();
    if (began === undefined || !slowest) return;
    const took = this.host.now!() - began;
    if (took < SLOW_FRAME) return;
    const seconds = plural(Math.round(took / 1000), "second");
    slowest.runtime.pause();
    this.host.error(
      slowest.node,
      slowest.script,
      `One frame took ${seconds}, so the game was paused at its slowest script.`,
    );
  }

  private innerTime = 0;

  private timed(runtime: Runtime, script: string | undefined, frame: boolean, act: () => void) {
    const report = this.host.scriptTime;
    if (!report || !this.host.now) return act();
    const outer = this.innerTime;
    this.innerTime = 0;
    const busy = runtime.busy;
    const { left } = this.budget;
    const began = this.host.now();
    try {
      act();
    } finally {
      const took = this.host.now() - began;
      const id = script ?? this.allEntries.find((e) => e.runtime === runtime)?.script;
      // Without limits nothing counts steps, so a script that's waiting counts as running.
      const ran = this.host.unlimited ? busy || runtime.busy : this.budget.left !== left;
      if (id) report(id, took - this.innerTime, ran, frame);
      this.innerTime = outer + took;
    }
  }

  /** Runs every script's part of the frame; gives back the one that took the longest and isn't done. */
  private tickScripts(dt: number): Entry | undefined {
    const watch = !this.host.unlimited && !!this.host.now;
    const now = () => this.host.now?.() ?? 0;
    let slowest: Entry | undefined;
    let longest = -1;
    let at = watch ? now() : 0;
    for (const entry of this.allEntries) {
      if (this.stopped(entry.node.id, entry.instance.key)) continue;
      const { runtime } = entry;
      this.timed(runtime, entry.script, true, () => runtime.tick(dt));
      if (!watch) continue;
      const after = now();
      if (after - at > longest && entry.runtime.state === "running") {
        longest = after - at;
        slowest = entry;
      }
      at = after;
    }
    return slowest;
  }

  /** Moves a smoothing camera's view part of the way to the camera, as Godot does. */
  private follow(dt: number): boolean {
    const size = settingsOf(PROJECT_SETTINGS, this.project.settings);
    const target = cameraView(this.root, (n) => this.live[n.id] ?? propsOf(n), {
      w: Number(size.width),
      h: Number(size.height),
    });
    const was = this.view;
    if (!target?.smoothing) {
      this.view = null;
      return was !== null;
    }
    if (!was) {
      this.view = { x: target.x, y: target.y };
      return true;
    }
    const k = 1 - Math.exp(-target.smoothing * dt);
    const x = was.x + (target.x - was.x) * k;
    const y = was.y + (target.y - was.y) * k;
    const near = Math.abs(target.x - x) < 0.01 && Math.abs(target.y - y) < 0.01;
    const next = near ? { x: target.x, y: target.y } : { x, y };
    if (next.x === was.x && next.y === was.y) return false;
    this.view = next;
    return true;
  }

  /** Sends `touched` to both nodes when two colliders start to overlap. */
  private collide() {
    const nodes = kindsOf(this.root).colliders;
    if (nodes.length < 2 && !this.contacts.size) return;
    // Paused, only nodes that run while paused start touching; the rest keep the touches they had.
    const still = new Set<string>();
    const shapes: {
      outline: Point[];
      id: string;
      node: SceneNode;
      group: string;
      space: string;
      meets: Meets;
    }[] = [];
    const layers = collisionLayers(this.project.settings);
    for (const node of nodes) {
      const chain = ancestors(this.root, node);
      const space = chain.find((n) => n.type === "Canvas")?.id ?? "";
      for (const id of this.liveIdsOf(node.id)) {
        const group = id.split("~")[1] ?? "";
        const p = this.live[id]!;
        if (p.visible === false || this.off(node.id, group)) continue;
        if (this.paused && this.stopped(node.id, group)) {
          still.add(id);
          continue;
        }
        // Positions add up from the parents; their rotation and scale aren't counted.
        let x = Number(p.x) || 0;
        let y = Number(p.y) || 0;
        for (const parent of chain) {
          if (parent.type === "Canvas" || !isA(parent.type, "Node2D")) break;
          const pp = this.live[liveIdOf(this.instances.get(group) ?? this.scene, parent.id)];
          x += Number(pp?.x) || 0;
          y += Number(pp?.y) || 0;
        }
        const meets = meetsOf(p, layers);
        shapes.push({ outline: shapeAt(node, p, x, y), id, node, group, space, meets });
      }
    }
    const now = new Set<string>();
    if (still.size)
      for (const key of this.contacts) if (key.split("|").some((id) => still.has(id))) now.add(key);
    const scene = this.scene;
    for (let i = 0; i < shapes.length; i++)
      for (let j = i + 1; j < shapes.length; j++) {
        const a = shapes[i]!;
        const b = shapes[j]!;
        if (a.space !== b.space || a.node === b.node || !canMeet(a.meets, b.meets)) continue;
        if (!overlaps(a.outline, b.outline)) continue;
        const key = `${a.id}|${b.id}`;
        now.add(key);
        if (this.contacts.has(key)) continue;
        this.emit(a.node.name, "touched", [b.node.name], a.group, a.node.id);
        this.emit(b.node.name, "touched", [a.node.name], b.group, b.node.id);
        // A handler that changed scenes started everything over.
        if (this.scene !== scene) return;
      }
    this.contacts = now;
  }

  /** Moves every node with Physics by its velocity, then keeps it on its screen. */
  private step(dt: number) {
    if (dt <= 0) return;
    const root = this.root;
    const { physics, colliders } = kindsOf(root);
    const rests = (node: SceneNode, id: string) => {
      const group = id.split("~")[1];
      return this.paused ? this.stopped(node.id, group) : this.off(node.id, group);
    };
    const moving = physics.filter((n) => this.liveIdsOf(n.id).some((id) => !rests(n, id)));
    if (!moving.length) return;
    const project = settingsOf(PROJECT_SETTINGS, this.project.settings);
    const offsetOf = (chain: SceneNode[], group: string) => {
      let ox = 0;
      let oy = 0;
      for (const parent of chain) {
        if (parent.type === "Canvas" || !isA(parent.type, "Node2D")) break;
        const pp = this.live[liveIdOf(this.instances.get(group) ?? this.scene, parent.id)];
        ox += Number(pp?.x) || 0;
        oy += Number(pp?.y) || 0;
      }
      return { ox, oy };
    };
    // Where every solid collider is at the start of the step, as an outline in its space.
    const layers = collisionLayers(this.project.settings);
    const solids = colliders.flatMap((node) => {
      const chain = ancestors(root, node);
      const space = chain.find((n) => n.type === "Canvas")?.id ?? "";
      return this.liveIdsOf(node.id)
        .filter(
          (id) =>
            this.live[id]!["collider.solid"] === true &&
            this.live[id]!.visible !== false &&
            !this.off(node.id, id.split("~")[1]),
        )
        .map((id) => {
          const p = this.live[id]!;
          const { ox, oy } = offsetOf(chain, id.split("~")[1] ?? "");
          const outline = shapeAt(node, p, (Number(p.x) || 0) + ox, (Number(p.y) || 0) + oy);
          return { id, node, space, outline, meets: meetsOf(p, layers) };
        });
    });
    // A camera's limits are the world's edges, in place of the first screen's.
    const limits = cameraView(root, (n) => this.live[n.id] ?? propsOf(n))?.limits ?? {};
    const bumped = new Map<string, [SceneNode, string, SceneNode, string]>();
    const resting = new Set<string>();
    for (const node of moving) {
      const chain = ancestors(root, node);
      const space = chain.find((n) => n.type === "Canvas")?.id ?? "";
      const collides = hasCollider(node);
      const view = chain.find((n) => n.type === "Canvas");
      const screen = view
        ? { l: 0, t: 0, w: Number(view.props.width ?? 480), h: Number(view.props.height ?? 360) }
        : {
            l: limits.left ?? 0,
            t: limits.top ?? 0,
            w: limits.right ?? Number(project.width),
            h: limits.bottom ?? Number(project.height),
          };
      for (const id of this.liveIdsOf(node.id)) {
        if (this.held.has(id)) continue;
        if (rests(node, id)) {
          resting.add(id);
          continue;
        }
        const p = this.live[id]!;
        const r = reach(node, p);
        const group = id.split("~")[1] ?? "";
        // x and y are from the parent, so the screen's edges are moved by where the parents are.
        const { ox: offsetX, oy: offsetY } = offsetOf(chain, group);
        let vx = Number(p[VELOCITY_X]) || 0;
        let vy = Number(p[VELOCITY_Y]) || 0;
        let x = Number(p.x) || 0;
        let y = Number(p.y) || 0;
        const gravity = Number(p["physics.gravity"]) || 0;
        const meets = meetsOf(p, layers);
        const hits = new Set<string>();
        const edges = String(p["physics.edges"] ?? "bounce");
        const keep = Number(p["physics.bounciness"] ?? 1);
        const clamp = (
          at: number,
          v: number,
          lo: number,
          hi: number,
          low: string,
          high: string,
        ) => {
          if (edges === "none" || hi < lo) return [at, v] as const;
          if (at < lo || at > hi) hits.add(at < lo ? low : high);
          else return [at, v] as const;
          if (edges === "wrap") return [at < lo ? hi : lo, v] as const;
          const edge = at < lo ? lo : hi;
          // Only speed out of the screen turns around, so one already heading back keeps going.
          if (at < lo ? v >= 0 : v <= 0) return [edge, v] as const;
          return [edge, edges === "bounce" ? -v * keep || 0 : 0] as const;
        };
        let onGround = false;
        // Small steps, so a slow frame can't carry something fast through a thin platform.
        const steps = Math.min(MAX_SUBSTEPS, Math.max(1, Math.ceil(dt / SUBSTEP)));
        const h = dt / steps;
        for (let s = 0; s < steps; s++) {
          vy += gravity * h;
          x += vx * h;
          y += vy * h;
          const top = screen.t + r.top - offsetY;
          const floor = screen.h - r.bottom - offsetY;
          onGround = (edges === "stop" || edges === "bounce") && floor >= top && y > floor;
          [x, vx] = clamp(
            x,
            vx,
            screen.l + r.left - offsetX,
            screen.w - r.right - offsetX,
            "left",
            "right",
          );
          [y, vy] = clamp(y, vy, top, floor, "top", "bottom");
          // Out of each solid it ran into, the shortest way; its speed into the solid stops or
          // bounces, and being pushed up means it's on the ground (slopes too).
          if (collides)
            for (const solid of solids) {
              if (solid.id === id || solid.space !== space || !canMeet(meets, solid.meets))
                continue;
              const push = pushOut(shapeAt(node, p, x + offsetX, y + offsetY), solid.outline);
              if (!push) continue;
              bumped.set(`${id}|${solid.id}`, [node, id, solid.node, solid.id]);
              x += push.nx * push.depth;
              y += push.ny * push.depth;
              const into = vx * push.nx + vy * push.ny;
              if (into < 0) {
                const by = edges === "bounce" ? (1 + keep) * into : into;
                vx -= by * push.nx;
                vy -= by * push.ny;
              }
              if (push.ny < -0.5) onGround = true;
            }
        }
        this.live[id] = {
          ...p,
          x,
          y,
          [VELOCITY_X]: vx,
          [VELOCITY_Y]: vy,
          "physics.onGround": onGround,
        };
        this.touched.add(id);
        for (const edge of hits) this.emit(node.name, "hitEdge", [edge], group, node.id);
      }
    }
    const before = this.bumps;
    this.bumps = new Set(bumped.keys());
    if (this.paused)
      for (const key of before) if (resting.has(key.split("|")[0]!)) this.bumps.add(key);
    for (const [key, [body, id, solid, solidId]] of bumped) {
      if (before.has(key)) continue;
      this.emit(body.name, "bumped", [solid.name], id.split("~")[1] ?? "", body.id);
      this.emit(solid.name, "bumped", [body.name], solidId.split("~")[1] ?? "", solid.id);
    }
  }

  /** Takes in an edited project. Idle scripts switch to the new code now, busy ones once they finish. */
  update(project: Project) {
    if (project === this.project) return;
    // Expanded, like this.root after, so nodes in placed scenes and subscenes keep their live values.
    const before = this.root;
    this.copies.clear();
    this.mixerEdited(projectBuses(this.project.settings), projectBuses(project.settings));
    this.project = project;
    this.reindex();
    this.reconcileAutoloads();
    if (this.fileId) return this.reconcile();
    if (!this.root) {
      this.clearScene();
      this.live = {};
      this.clones = [];
      this.host.changed?.();
      this.host.rewired?.();
      return;
    }
    this.syncLive(before, this.root);
    this.reconcile();
  }

  // Autoloads go by their file's name, unless the scene has a node called that.
  private reindex() {
    this.byName = new Map([
      ...autoloads(this.project).map((f): [string, string] => [f.name, fileNode(f).id]),
      ...allNodes(this.root)
        .filter((n) => !isInsideInstance(n.id))
        .map((n): [string, string] => [n.name, n.id]),
    ]);
  }

  private syncLive(before: SceneNode | null, after: SceneNode | null) {
    const old = new Map(allNodes(before).map((n) => [n.id, n]));
    const nodes = new Map(allNodes(after).map((n) => [n.id, n]));
    const keep = new Set<string>();
    for (const c of this.clones)
      if (nodes.has(c.of) && (!c.within || keep.has(c.within))) keep.add(c.key);
    const clones = this.clones.filter((c) => keep.has(c.key));
    const live: LiveProps = {};
    for (const [id, props] of Object.entries(this.live)) {
      const [base, key] = id.split("~");
      if (!nodes.has(base!) || (key && !keep.has(key))) continue;
      live[id] = props;
    }
    for (const node of nodes.values()) {
      const was = old.get(node.id);
      // The design changed (an edit, undo or restore), so the app shows it.
      if (!was) live[node.id] = propsOf(node);
      else if (was.props !== node.props)
        // A prop no longer set (a style taken off) goes back to its default.
        for (const [prop, value] of Object.entries({ ...unset(node, was), ...node.props }))
          if (was.props[prop] !== value)
            for (const id of Object.keys(live))
              if (id === node.id || id.startsWith(`${node.id}~`))
                live[id] = { ...live[id], [prop]: copyValue(value) };
    }
    this.live = live;
    this.clones = clones;
    this.host.changed?.();
  }

  private reconcile() {
    if (this.fileId) return this.reconcileFile();
    const root = this.root;
    if (!root) return;
    this.stale = false;
    this.scene.root = root;
    const nodes = new Map(allNodes(root).map((n) => [n.id, n]));
    const instances = new Map<string, Instance>([["", this.scene]]);
    for (const entry of this.entries) {
      const { instance } = entry;
      if (!instance.key || instances.has(instance.key)) continue;
      const of = this.clones.find((c) => c.key === instance.key);
      const node = of && nodes.get(of.of);
      if (node) {
        instance.root = node;
        instances.set(instance.key, instance);
      }
    }
    const byKey = new Map(
      this.entries.map((e) => [`${e.instance.key}|${e.node.id}|${e.script}`, e]),
    );
    const next: Entry[] = [];
    let swapped = false;
    for (const instance of instances.values()) {
      for (const node of allNodes(instance.root)) {
        for (const { script, base, owner } of this.scriptsOn(node)) {
          const key = `${instance.key}|${node.id}|${script.id}`;
          const old = byKey.get(key);
          byKey.delete(key);
          const shape = this.shapeOf(node, script.id, owner, base);
          if (old && old.program === script.program && old.shape === shape) {
            next.push({ ...old, node });
            continue;
          }
          // Paused in the debugger: the new code waits until it carries on.
          if (old?.runtime.state === "paused") {
            this.stale = true;
            next.push(old);
            continue;
          }
          const entry = this.makeEntry(node, script.id, script.program, instance, shape, base);
          if (!entry.problems) {
            if (old && !old.problems) entry.runtime.adopt(old.runtime);
            entry.runtime.restart(
              liveRestarts(old, script.program, instance.key ? "cloned" : "started"),
            );
          } else entry.last = lastRun(old);
          old?.runtime.stop();
          next.push(entry);
          swapped = true;
        }
      }
    }
    for (const gone of byKey.values()) {
      gone.runtime.stop();
      swapped = true;
    }
    this.entries = next;
    if (swapped) this.host.rewired?.();
  }

  private reconcileFile() {
    this.stale = false;
    const file = findFile(this.project, this.fileId);
    const old = this.entries[0];
    if (!file) {
      this.clearScene();
      this.host.rewired?.();
      return;
    }
    const node = fileNode(file);
    const shape = JSON.stringify(sceneInfo(this.project, undefined, node));
    if (old && old.program === file.program && old.shape === shape) {
      this.entries = [{ ...old, node }];
      return;
    }
    if (old?.runtime.state === "paused") {
      this.stale = true;
      return;
    }
    this.scene.root = node;
    const entry = this.makeEntry(node, file.id, file.program, this.scene, shape);
    if (!entry.problems) {
      if (old && !old.problems) entry.runtime.adopt(old.runtime);
      entry.runtime.restart(liveRestarts(old, file.program, "started"));
    } else entry.last = lastRun(old);
    old?.runtime.stop();
    this.entries = [entry];
    this.host.rewired?.();
  }

  private startScripts(instance: Instance, mode: "quiet" | "clone") {
    const root = this.root;
    if (!root) return;
    for (const node of allNodes(instance.root)) {
      for (const { script, base, owner } of this.scriptsOn(node)) {
        const shape = this.shapeOf(node, script.id, owner, base);
        const entry = this.makeEntry(node, script.id, script.program, instance, shape, base, mode);
        this.entries = [
          ...this.entries.filter(
            (e) => !(e.instance === instance && e.node.id === node.id && e.script === script.id),
          ),
          entry,
        ];
      }
    }
  }

  /** A node's own scripts, then those of its classes' bases. */
  private scriptsOn(node: SceneNode): Running[] {
    return [
      ...scriptsOf(this.project, node).map((script) => ({ script, owner: node })),
      ...baseScriptsFor(this.project, node.type).map((ref) => ({
        script: ref.script,
        base: ref.base,
        owner: ref.node,
      })),
    ];
  }

  private makeEntry(
    node: SceneNode,
    script: string,
    program: Program,
    instance: Instance,
    shape: string,
    base?: NodeClassName,
    mode: "quiet" | "clone" = "quiet",
  ): Entry {
    const { info, checked } = this.infoIn(node, base);
    let diagnostics = checked.get(program);
    const own = base ? program : this.programOn(node, script, program);
    if (!diagnostics) checked.set(program, (diagnostics = check(own, info).diagnostics));
    const runtime = new Runtime(own, {
      scene: this.hostFor(node, instance, base),
      diagnostics,
      print: (text) => this.host.print(node, script, text),
      onError: (error) => this.host.error(node, script, error.message, error.nodeId),
      storage: this.host.storage?.(),
      keyDown: (key) => this.host.keyDown?.(key) ?? false,
      keyPressTime: (key) => this.host.keyPressTime?.(key) ?? 0,
      screen: () => {
        const { width, height } = settingsOf(PROJECT_SETTINGS, this.project.settings);
        return { width: Number(width), height: Number(height) };
      },
      fields: publicValues(node, script, program, recordsFor(this.project, program)),
      shared: this.sharedOf(script),
      ...(this.host.unlimited
        ? {
            maxStepsPerTick: Infinity,
            maxCallDepth: Infinity,
            maxListLength: Infinity,
            maxTextLength: Infinity,
          }
        : { budget: this.budget }),
      ...(program.globals.some((g) => g.saved) && {
        scriptName: findScript(this.project, script)?.script.name,
      }),
    });
    const entry: Entry = { node, script, program, shape, instance, runtime, ...(base && { base }) };
    try {
      runtime.start({ quiet: true });
      if (mode === "clone") runtime.begin("cloned");
    } catch (error) {
      if (!(error instanceof ProgramHasErrors)) throw error;
      entry.problems = error.diagnostics;
    }
    return entry;
  }

  /** A script on several nodes waits for its own node's signals on each, not for the first one's. */
  private programOn(node: SceneNode, script: string, program: Program): Program {
    const homes = attachedTo(this.project, script);
    const self = homes.length > 1 && this.infoOf(node).info.self;
    const first = homes[0]?.node.name;
    if (!self || !first || self === first) return program;
    return renameEventNodes(program, new Map([[first, self]]));
  }

  private sharedOf(script: string) {
    let shared = this.shared.get(script);
    if (!shared) this.shared.set(script, (shared = new Map()));
    return shared;
  }

  private warn(entry: Entry, handles: (script: Program["scripts"][number]) => boolean) {
    const program = entry.base
      ? entry.program
      : this.programOn(entry.node, entry.script, entry.program);
    if (entry.warned || !program.scripts.some(handles)) return;
    entry.warned = true;
    const name =
      this.scriptsOn(entry.node).find((s) => s.script.id === entry.script)?.script.name ??
      entry.node.name;
    this.host.info(`${name}.ts has problems, so it can't respond yet. See Problems.`);
  }

  private infoIn(node: SceneNode, base?: NodeClassName) {
    const owner = base
      ? baseScriptsFor(this.project, node.type).find((r) => r.base === base)
      : null;
    return owner ? this.infoFor(this.playing, owner.node) : this.infoOf(node);
  }

  private hostFor(node: SceneNode, instance: Instance, base?: NodeClassName): SceneHost {
    const own = (name: string) => name === SELF || (!!base && name === base);
    const nodeId = (name: string) => (own(name) ? node.id : (this.resolveName(node, name) ?? name));
    return {
      info: this.infoIn(node, base).info,
      get: (name, path) => this.readProp(nodeId(name), path, instance),
      set: (name, path, value) => this.writeProp(nodeId(name), path, value, instance),
      call: (name, method, args) => this.callMethod(nodeId(name), method, instance.key, args),
      setPaused: (paused) => this.setPaused(paused),
      paused: () => this.paused,
      setCursorHidden: (hidden) => this.host.setCursorHidden?.(hidden),
      setCursor: (cursor) => this.host.setCursor?.(cursor),
      setCursorImage: (image) => this.host.setCursorImage?.(image),
      copyText: (text) => this.host.copyText?.(text),
      confirm: this.host.confirm && ((question) => this.host.confirm!(question)),
      ask: this.host.ask && ((question) => this.host.ask!(question)),
      hitStop: (seconds) => this.hitStop(seconds),
      soundTime: (name) => this.soundTime(liveIdOf(instance, node.id), name),
      urlParams: this.host.urlParams,
      projectLink: (values) => this.host.projectLink?.(values) ?? "",
      measure: (name) => this.measure(nodeId(name), instance.key),
      playSound: (name) => this.playSound(liveIdOf(instance, node.id), name),
      stopSound: (name) => this.stopSound(liveIdOf(instance, node.id), name),
      stopAllSounds: () => this.stopAllSounds(),
      setVolume: (bus, percent) => this.setVolume(bus, percent),
      volumeOf: (bus) => this.volumeOf(bus),
      setBusMuted: (bus, muted) => this.setBusMuted(bus, muted),
      busMuted: (bus) => this.busMuted(bus),
      changeScene: (name, transition) => this.changeScene(name, transition),
      sceneName: () => this.playing?.name ?? "",
      switchSubscene: (to, transition) => this.switchSubscene(to, transition),
      subscene: () => this.subsceneInfo,
      spawn: (name, at, values) =>
        this.spawn(node, name, "node" in at ? { within: nodeId(at.node) } : at, values),
      isA: (name, scene) => this.isAt(node, name, scene),
      clone: (name) => {
        const other = name && this.nodeAt(nodeId(name));
        if (!other || other.id === node.id) return this.cloneOf(node, instance);
        this.cloneOf(other, instance.ids.has(other.id) ? instance : this.scene);
      },
      ...(instance.key
        ? { remove: () => this.removeClone(instance) }
        : this.spawned.some((s) => s.node.id === node.id) && {
            remove: () => this.removeSpawned(node.id),
          }),
    };
  }

  // A Control's position is its placement choice, not a vector.
  private vectorAt(nodeId: string, path: string) {
    const vector = VECTOR_PROPS[path];
    const found = vector && this.nodeAt(nodeId);
    return found && !specOf(found).props.some((p) => p.name === vector.x) ? undefined : vector;
  }

  private readProp(nodeId: string, path: string, instance: Instance): Value {
    const id = liveIdOf(instance, nodeId);
    const vector = this.vectorAt(nodeId, path);
    if (vector) {
      const kept = this.live[id];
      return { x: Number(kept?.[vector.x]) || 0, y: Number(kept?.[vector.y]) || 0 };
    }
    const prop = keptPropName(path);
    const found = this.nodeAt(nodeId);
    const spec = found && specOf(found).props.find((p) => p.name === prop);
    const script = !spec && this.publicRuntime(nodeId, instance, prop);
    if (script) return script.readGlobal(prop)!;
    const value = this.live[id]?.[prop];
    // Scripts change lists in place (push), so the app redraws after they run.
    if (Array.isArray(value)) this.touched.add(id);
    return scriptValue(spec, value);
  }

  private writeProp(nodeId: string, path: string, value: Value, instance: Instance) {
    const id = liveIdOf(instance, nodeId);
    const vector = this.vectorAt(nodeId, path);
    if (vector) {
      const v = value as { x?: unknown; y?: unknown };
      this.setProp(id, vector.x, Number(v.x) || 0);
      this.setProp(id, vector.y, Number(v.y) || 0);
      return;
    }
    const prop = keptPropName(path);
    const found = this.nodeAt(nodeId);
    // An autoload isn't in the scene, so only its public variables can be set.
    const script =
      !(found && specOf(found).props.some((p) => p.name === prop)) &&
      this.publicRuntime(nodeId, instance, prop);
    if (script) script.writeGlobal(prop, value);
    else if (prop === "hasFocus" && found && isA(found.type, "Control"))
      this.focus(found.name, instance.key, value === true, found.id);
    else this.setProp(id, prop, value as PropValue);
  }

  /** A copy of a prefab as a script that hears its signal gets it: the same one every time. */
  private copyValue(nodeId: string, scene: Scene, group: string): CopyValue {
    const instance = this.instances.get(group) ?? this.scene;
    const id = liveIdOf(instance, nodeId);
    let copy = this.copies.get(id);
    if (!copy) {
      const { copies } = copyInfo(this.project);
      copy = new CopyValue(identifierOf(scene.name), {
        names: Object.keys(copies?.[scene.name]?.props ?? {}),
        // Its public variables come before properties of the same name, as `copyInfo` types them.
        get: (name) => {
          const script = this.publicRuntime(nodeId, instance, name);
          return script ? script.readGlobal(name)! : this.readProp(nodeId, name, instance);
        },
        set: (name, value) => {
          const script = this.publicRuntime(nodeId, instance, name);
          if (script) script.writeGlobal(name, value);
          else this.writeProp(nodeId, name, value, instance);
        },
        gone: () => !this.live[id],
      });
      this.copies.set(id, copy);
    }
    return copy;
  }

  /** The running script on a node that has this public variable: in the same clone if there is one. */
  private publicRuntime(nodeId: string, instance: Instance, name: string) {
    let original: Entry | undefined;
    const holds = (e: Entry) => e.program.globals.some((g) => g.public && g.name === name);
    for (const e of [
      ...this.autoloadEntries.filter((a) => a.node.id === nodeId),
      ...this.entriesOn(nodeId),
    ]) {
      if (e.instance !== instance && (original || e.instance.key)) continue;
      if (!holds(e)) continue;
      if (e.instance === instance) return e.runtime;
      original = e;
    }
    return original?.runtime;
  }

  private cloneOf(node: SceneNode, from: Instance) {
    if (node.id === this.root?.id) {
      this.host.error(node, "", "The scene's root can't be cloned. Clone a node inside it.");
      return;
    }
    if (!this.host.unlimited && this.clones.length >= MAX_CLONES) {
      this.host.error(node, "", `There can be at most ${MAX_CLONES} clones at once.`);
      return;
    }
    const key = `c${++this.made}`;
    const nodes = allNodes(node);
    const ids = new Map(nodes.map((n) => [n.id, `${n.id}~${key}`]));
    this.live = {
      ...this.live,
      ...Object.fromEntries(
        nodes.map((n) => [
          ids.get(n.id)!,
          this.live[liveIdOf(from, n.id)]
            ? copyProps(this.live[liveIdOf(from, n.id)]!)
            : propsOf(n),
        ]),
      ),
    };
    const within = node.id === from.root.id ? from.within : from.key;
    const instance: Instance = { key, within, root: node, ids, parent: from };
    this.instances.set(key, instance);
    const clone = { key, of: node.id, within, ids: Object.fromEntries(ids) };
    // Placed before the clone it came from; a clone of an original goes after its other clones.
    const at = node.id === from.root.id ? this.clones.findIndex((c) => c.key === from.key) : -1;
    this.clones = at < 0 ? [...this.clones, clone] : this.clones.toSpliced(at, 0, clone);
    this.host.changed?.();
    this.timers = [...this.timers, ...timersIn(node, key)];
    this.startScripts(instance, "clone");
    this.host.rewired?.();
  }

  private removeClone(instance: Instance) {
    const gone = new Set([instance.key]);
    for (const clone of this.clones) if (gone.has(clone.within)) gone.add(clone.key);
    for (const entry of this.entries) if (gone.has(entry.instance.key)) entry.runtime.stop();
    this.entries = this.entries.filter((e) => !gone.has(e.instance.key));
    this.clones = this.clones.filter((c) => !gone.has(c.key));
    this.timers = this.timers.filter((t) => !gone.has(t.group));
    for (const key of gone) this.instances.delete(key);
    this.live = Object.fromEntries(
      Object.entries(this.live).filter(([id]) => !gone.has(id.split("~")[1] ?? "")),
    );
    this.host.changed?.();
  }
}
