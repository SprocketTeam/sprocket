import { plural } from "./plural.ts";
import {
  constructorOf,
  eventParams,
  enabledBody,
  withoutDisabled,
  type ClassDecl,
  type Expr,
  type ExtensionFields,
  type FieldInit,
  type FunctionDecl,
  type MethodDecl,
  type Program,
  type SceneInfo,
  type Script,
  type Stmt,
} from "./ast.ts";
import {
  builtins,
  CopyValue,
  memoryStorage,
  asList,
  asNumber,
  asSequence,
  asText,
  ObjectValue,
  outOfRange,
  savedKey,
  StoreHandle,
  type Asked,
  type Questions,
  type Builtin,
  type Host,
  type RecordValue,
  type StorageHost,
  type UrlParams,
  type Value,
  READS,
} from "./builtins.ts";
import { fromCopies } from "./copies.ts";
import { findBlock, type BlockBehavior, type BodyControl } from "./extensions.ts";
import { check, type Diagnostic } from "./check.ts";
import { easeAt, type Ease } from "./ease.ts";

export type RuntimeState = "idle" | "running" | "paused" | "finished";

export interface RuntimeError {
  nodeId: string;
  message: string;
}

export interface RuntimeOptions {
  print?: (text: string) => void;
  random?: () => number;
  onError?: (error: RuntimeError) => void;
  /** Infinity turns the limit off. */
  maxStepsPerTick?: number;
  /** How deep calls can nest before the script stops; Infinity turns it off. */
  maxCallDepth?: number;
  /** Infinity turns the limit off. */
  maxListLength?: number;
  /** Infinity turns the limit off. */
  maxTextLength?: number;
  /** Steps shared by every runtime in a frame, so many clones can't freeze it together. */
  budget?: StepBudget;
  scene?: SceneHost;
  /** What checking the program with this scene found, so many runtimes of one script check it once. */
  diagnostics?: readonly Diagnostic[];
  /** Where saved data goes. Kept in memory, for this run only, without one. */
  storage?: StorageHost;
  /** Whether a key is held now; nothing is held without one. */
  keyDown?: (key: string) => boolean;
  /** When a key was last pressed, in seconds since 1970; 0 without one. */
  keyPressTime?: (key: string) => number;
  /** The game screen's size in pixels; 480 by 360 without one. */
  screen?: () => { width: number; height: number };
  /** This node's own values for the script's public variables, set in the Inspector. */
  fields?: Record<string, Value>;
  /** The script's name, which keeps its saved variables apart from other scripts' (`$saved:Player.best`). */
  scriptName?: string;
  /** Where the script's static variables live, shared by every runtime of the script (its clones too). */
  shared?: Map<string, Value>;
  /** What extension blocks do for this runtime alone, instead of what their extension registered. */
  behaviorOf?: (extension: string, block: string) => BlockBehavior | undefined;
}

/** One frame's step allowance for every script and clone; `refill` starts the next frame. */
export class StepBudget {
  left: number;
  constructor(readonly steps = 1_000_000) {
    this.left = steps;
  }
  refill(): void {
    this.left = this.steps;
  }
}

// Script variables, with the static ones kept in the map every runtime of the script shares.
class Globals extends Map<string, Value> {
  constructor(
    private readonly shared: Map<string, Value>,
    private readonly statics: ReadonlySet<string>,
  ) {
    super();
  }
  override get(name: string) {
    return this.statics.has(name) ? this.shared.get(name) : super.get(name);
  }
  override has(name: string) {
    return this.statics.has(name) ? this.shared.has(name) : super.has(name);
  }
  override set(name: string, value: Value) {
    if (this.statics.has(name)) this.shared.set(name, value);
    else super.set(name, value);
    return this;
  }
  override get size() {
    return super.size + [...this.statics].filter((n) => this.shared.has(n)).length;
  }
  override *entries(): MapIterator<[string, Value]> {
    yield* super.entries();
    for (const name of this.statics)
      if (this.shared.has(name)) yield [name, this.shared.get(name)!];
  }
  override [Symbol.iterator]() {
    return this.entries();
  }
}

export interface SceneHost extends Questions {
  info: SceneInfo;
  get(node: string, prop: string): Value;
  set(node: string, prop: string, value: Value): void;
  call?(node: string, method: string, args: Value[]): void;
  /** Switches once the current step finishes, like Godot's change_scene. */
  changeScene?(name: string, transition?: string): void;
  /** The name of the page or scene showing now. */
  sceneName?(): string;
  /** Moves the showing scene's Subscenes node on; a number counts from 1, text is a name. Applies once the step finishes. */
  switchSubscene?(to: "next" | "restart" | number | (string & {}), transition?: string): void;
  subscene?(): { number: number; count: number; name: string };
  setPaused?(paused: boolean): void;
  paused?(): boolean;
  setCursorHidden?(hidden: boolean): void;
  setCursor?(cursor: string): void;
  setCursorImage?(image: string): void;
  copyText?(text: string): void;
  urlParams?: UrlParams;
  projectLink?(values: Record<string, string>): string;
  measure?(node: string): { width: number; height: number };
  /** Plays one of this node's sounds by name; says while it's still playing, or undefined when there's no such sound. */
  playSound?(name: string): (() => boolean) | undefined;
  stopSound?(name: string): void;
  hitStop?(seconds: number): void;
  soundTime?(name: string): number;
  stopAllSounds?(): void;
  setVolume?(bus: string, percent: number): void;
  volumeOf?(bus: string): number;
  setBusMuted?(bus: string, muted: boolean): void;
  busMuted?(bus: string): boolean;
  /** Places a copy of a scene at a point, or inside a node. `values` start its public variables. */
  spawn?(
    scene: string,
    at: { x: number; y: number } | { node: string },
    values: Record<string, Value>,
  ): void;
  /** Whether the node this script calls `name` is a placed copy of the scene. */
  isA?(name: string, scene: string): boolean;
  /** Copies this script's node, or the one it calls `node`. */
  clone?(node?: string): void;
  remove?(): void;
}

export interface FrameSnapshot {
  name: string;
  locals: Record<string, Value>;
}

export interface Snapshot {
  time: number;
  globals: Record<string, Value>;
  /** `paused` marks the task stopped at a breakpoint or step, if any. */
  tasks: { scriptId: string; frames: FrameSnapshot[]; paused?: boolean }[];
}

export class ProgramHasErrors extends Error {
  constructor(readonly diagnostics: Diagnostic[]) {
    super(`The program has ${plural(diagnostics.length, "error")} to fix before it can run.`);
  }
}

/** Copies values for a snapshot, keeping objects' classes (structuredClone drops them) and cycles. */
function valueCopier() {
  const seen = new Map<object, Value>();
  const copy = (value: Value): Value => {
    if (typeof value !== "object" || value instanceof StoreHandle) return value;
    const done = seen.get(value);
    if (done !== undefined) return done;
    if (Array.isArray(value)) {
      const out: Value[] = [];
      seen.set(value, out);
      for (const item of value) out.push(copy(item));
      return out;
    }
    if (value instanceof ObjectValue) {
      const fields: Record<string, Value> = {};
      const out = new ObjectValue(value.className, fields);
      seen.set(value, out);
      for (const [k, v] of Object.entries(value.fields)) writeField(fields, k, copy(v));
      return out;
    }
    const out: Record<string, Value> = {};
    seen.set(value, out);
    for (const [k, v] of Object.entries(value)) writeField(out, k, copy(v));
    return out;
  };
  return copy;
}

type Signal =
  | { kind: "step"; nodeId: string }
  | { kind: "wait"; seconds: number }
  | { kind: "frame" };
type Run<T = void> = Generator<Signal, T, void>;

class SprocketError extends Error {
  constructor(
    readonly nodeId: string,
    message: string,
    /** Not something wrong, just a value that can't be shown right now. */
    readonly notice = false,
  ) {
    super(message);
  }
}

/** How a body ended early, when a "break" or "continue" did it. */
type Flow = "break" | "continue" | void;

class ReturnSignal {
  constructor(readonly value: Value) {}
}

interface Frame {
  name: string;
  scopes: Map<string, Value>[];
  self?: ObjectValue;
  owner?: ClassDecl;
}

interface Task {
  scriptId: string;
  run: Run<Flow>;
  frames: Frame[];
  wakeAt: number;
  done: boolean;
  reporting?: boolean;
  /** Where its questions show, in place of the game's screen. */
  questions?: Questions;
  /** A tween going on by itself, after the script that started it moved on. */
  tween?: boolean;
  args?: Value[];
}

/** A script an event started, for whoever sent it to wait for or give up on. */
export interface Handling {
  state(): "going" | "done" | "stopped";
  cancel(): void;
}

export type Report =
  | { ok: true; value: Value }
  | { ok: false; nodeId: string; message: string; notice?: boolean; cancelled?: boolean };

export interface ReportOptions {
  /** Where its questions show, in place of the game's screen. */
  questions?: Questions;
  /** It has to wait for its value: an answer, a web request, or some time. */
  onWait?: () => void;
  /** Gives up on the value. What it asked for goes away. */
  signal?: AbortSignal;
}

// Absorbs floating-point drift when many small ticks add up to a wait's duration.
const TIME_EPSILON = 1e-9;

export class Runtime {
  readonly breakpoints = new Set<string>();
  /** A breakpoint with a condition pauses only when it's true (or can't be worked out). */
  readonly conditions = new Map<string, Expr>();
  /** Logpoints: breakpoints that hand their value to `onLog` and carry on. */
  readonly logs = new Map<string, Expr>();
  onLog?: (report: Report) => void;
  readonly errors: RuntimeError[] = [];
  state: RuntimeState = "idle";
  time = 0;
  currentNode: string | null = null;

  private readonly globals: Globals;
  private readonly functions = new Map<string, FunctionDecl>();
  private readonly classes = new Map<string, ClassDecl>();
  private readonly statics = new Map<string, Map<string, Value>>();
  private readonly host: Host;
  private readonly maxSteps: number;
  private readonly maxDepth: number;
  private readonly maxList: number;
  private readonly maxText: number;
  private tasks: Task[] = [];
  /** Tasks started since the last round, which `runFresh` may run early. */
  private fresh: Task[] = [];
  private roundIndex = 0;
  private roundActive = false;
  /**
   * Where the next pause is: any block (`depth` undefined), or for Step Over and Step Out, a block
   * in this task with at most this many frames.
   */
  private stepping: { task?: Task; depth?: number } | null = null;
  private readonly blockState = new Map<string, Record<string, unknown>>();
  private readonly tweens = new Map<string, object>();
  /** Saved variables, with what was last written to storage for each. */
  private readonly saved = new Map<string, string | undefined>();
  private readonly storage = new Map<string, string>();

  private readonly asking = new Set<Asked>();
  /** How to give up on each reporter that's waiting for its value. */
  private readonly reports = new Set<() => void>();
  /** The debugger is working something out, so nothing may show a question. */
  private evaluating = false;

  private readonly program: Program;

  constructor(
    source: Program,
    private readonly options: RuntimeOptions = {},
  ) {
    const program = withoutDisabled(source);
    this.program = program;
    this.host = {
      print: options.print ?? ((text) => console.log(text)),
      random: options.random ?? Math.random,
      storage: options.storage ?? memoryStorage(),
      keyDown: options.keyDown ?? (() => false),
      keyPressTime: options.keyPressTime,
      screen: options.screen ?? (() => ({ width: 480, height: 360 })),
      sceneName: () => options.scene?.sceneName?.() ?? "",
      subscene: () => options.scene?.subscene?.() ?? { number: 0, count: 0, name: "" },
      setPaused: (paused) => options.scene?.setPaused?.(paused),
      setCursorHidden: (hidden) => options.scene?.setCursorHidden?.(hidden),
      setCursor: (cursor) => options.scene?.setCursor?.(cursor),
      setCursorImage: (image) => options.scene?.setCursorImage?.(image),
      copyText: (text) => options.scene?.copyText?.(text),
      confirm: options.scene?.confirm && ((question) => options.scene!.confirm!(question)),
      ask: options.scene?.ask && ((question) => options.scene!.ask!(question)),
      get urlParams() {
        return options.scene?.urlParams;
      },
      projectLink: (values) => options.scene?.projectLink?.(values) ?? "",
      paused: () => options.scene?.paused?.() ?? false,
      measure: (node) => options.scene?.measure?.(node) ?? { width: 0, height: 0 },
      hitStop: (seconds) => options.scene?.hitStop?.(seconds),
      soundTime: (name) => options.scene?.soundTime?.(name) ?? 0,
      stopAllSounds: () => options.scene?.stopAllSounds?.(),
      setVolume: (bus, percent) => options.scene?.setVolume?.(bus, percent),
      volumeOf: (bus) => options.scene?.volumeOf?.(bus) ?? 100,
      setBusMuted: (bus, muted) => options.scene?.setBusMuted?.(bus, muted),
      busMuted: (bus) => options.scene?.busMuted?.(bus) ?? false,
    };
    this.maxSteps = options.maxStepsPerTick ?? 100_000;
    const statics = new Set(program.globals.filter((g) => g.static).map((g) => g.name));
    this.globals = new Globals(options.shared ?? new Map(), statics);
    this.maxDepth = options.maxCallDepth ?? 500;
    this.maxList = options.maxListLength ?? 1_000_000;
    this.maxText = options.maxTextLength ?? 10_000_000;
    for (const fn of program.functions) this.functions.set(fn.name, fn);
    for (const decl of program.classes ?? []) this.classes.set(decl.name, decl);
    for (const global of program.globals) {
      if (global.saved) this.saved.set(global.name, undefined);
      if (global.saved && global.storage) this.storage.set(global.name, global.storage);
    }
  }

  /** `quiet` sets up memory and listens without starting `when Run clicked` scripts. */
  start({ clone = false, quiet = false }: { clone?: boolean; quiet?: boolean } = {}): void {
    const { diagnostics } = this.options.diagnostics
      ? this.options
      : check(this.program, this.options.scene?.info);
    if (diagnostics?.length) throw new ProgramHasErrors([...diagnostics]);

    if (!this.early && !this.setUp()) {
      this.state = "finished";
      return;
    }

    this.tasks = quiet
      ? []
      : this.program.scripts
          .filter((script) => script.event.kind === (clone ? "cloned" : "started"))
          .map((script) => this.createTask(script, []));
    this.state = this.tasks.length || this.listening ? "running" : "finished";
  }

  private early = false;

  private setUp(): boolean {
    for (const store of this.program.stores ?? [])
      this.globals.set(store.name, new StoreHandle(store.name));
    const setup: Task = { scriptId: "", run: undefined!, frames: [], wakeAt: 0, done: false };
    for (const decl of this.program.classes ?? []) {
      const statics = new Map<string, Value>();
      this.statics.set(decl.name, statics);
      for (const member of decl.members) {
        if (member.kind !== "field" || !member.static || !member.value) continue;
        try {
          drain(this.evalExpr(setup, member.value), (value) => statics.set(member.name, value));
        } catch (error) {
          this.fail(setup, tooDeep(error) ? new SprocketError(member.value.id, TOO_DEEP) : error);
          return false;
        }
      }
    }
    const fields = this.options.fields ?? {};
    // Another node running this script already started its static variables.
    const started = new Set(
      this.program.globals.filter((g) => g.static && this.globals.has(g.name)).map((g) => g.name),
    );
    for (const global of this.program.globals) {
      if (started.has(global.name)) continue;
      if (global.public && !global.static && global.name in fields) {
        this.globals.set(global.name, fields[global.name]!);
        continue;
      }
      try {
        // The checker rules out pausing here, so this runs to completion.
        drain(this.evalExpr(setup, global.value), (value) => this.globals.set(global.name, value));
      } catch (error) {
        this.fail(setup, tooDeep(error) ? new SprocketError(global.value.id, TOO_DEEP) : error);
        return false;
      }
    }
    for (const name of this.saved.keys()) {
      if (started.has(name)) {
        this.saved.set(name, JSON.stringify(this.globals.get(name)));
        continue;
      }
      const stored = this.host.storage.get(
        savedKey(name, this.options.scriptName, this.storage.get(name)),
      );
      // A value saved before the variable's type changed is left out.
      if (stored !== undefined && stored !== null && sameShape(stored, this.globals.get(name)!))
        this.globals.set(name, stored);
      this.saved.set(name, JSON.stringify(this.globals.get(name)));
    }
    return true;
  }

  /** Saves what other scripts changed in place, like a page pushing into an Autoload's list. */
  saveChanges(): void {
    if (this.saved.size) this.keepSaved();
  }

  /** Writes saved variables that changed, including lists and records changed in place. */
  private keepSaved(name?: string) {
    for (const key of name === undefined ? this.saved.keys() : [name]) {
      if (!this.saved.has(key) || !this.globals.has(key)) continue;
      const value = this.globals.get(key);
      const json = JSON.stringify(value);
      if (json === this.saved.get(key)) continue;
      this.saved.set(key, json);
      this.host.storage.set(savedKey(key, this.options.scriptName, this.storage.get(key)), value);
    }
  }

  /** Works out one value, beside whatever is running. */
  report(expr: Expr, options: ReportOptions = {}): Promise<Report> {
    return this.aside(expr.id, (task) => this.evalExpr(task, expr), options);
  }

  /** Runs some blocks once, beside whatever is running. An error ends only them. */
  runBlocks(body: Stmt[], options: ReportOptions = {}): Promise<Report> {
    return this.aside(body[0]?.id ?? "", (task) => this.runBody(task, body), options);
  }

  private *runBody(task: Task, body: Stmt[]): Run<Value> {
    task.frames.push({ name: "script", scopes: [new Map([["delta", 1 / 60]])] });
    yield* this.execBlock(task, enabledBody(body));
    this.keepSaved();
    return undefined;
  }

  private aside(
    id: string,
    start: (task: Task) => Run<Value>,
    { questions, onWait, signal }: ReportOptions,
  ): Promise<Report> {
    if (this.state === "idle" && !this.globals.size && !this.setUp()) {
      const error = this.errors.at(-1)!;
      return Promise.resolve({ ok: false, ...error });
    }
    const task: Task = {
      scriptId: "",
      run: undefined!,
      frames: [],
      wakeAt: 0,
      done: false,
      reporting: true,
      questions,
    };
    const run = start(task);
    let steps = 0;
    let waited = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    return new Promise((resolve) => {
      const finish = (report: Report) => {
        this.reports.delete(cancel);
        signal?.removeEventListener("abort", cancel);
        resolve(report);
      };
      const cancel = () => {
        clearTimeout(timer);
        finish({ ok: false, nodeId: id, message: "Cancelled.", cancelled: true });
        run.return(undefined);
      };
      const later = (ms: number) => {
        steps = 0;
        timer = setTimeout(pump, ms);
        if (waited) return;
        waited = true;
        this.reports.add(cancel);
        signal?.addEventListener("abort", cancel);
        onWait?.();
      };
      const pump = () => {
        try {
          for (;;) {
            const result = run.next();
            if (result.done) return finish({ ok: true, value: result.value });
            const { value: next } = result;
            if (next.kind === "step" && ++steps > this.maxSteps) {
              run.return(undefined);
              return finish({
                ok: false,
                nodeId: next.nodeId,
                message: "This took too long to work out, so it was stopped.",
              });
            }
            if (next.kind === "frame") return later(16);
            if (next.kind === "wait") return later(next.seconds * 1000);
          }
        } catch (error) {
          if (error instanceof ReturnSignal) return finish({ ok: true, value: error.value });
          finish({
            ok: false,
            nodeId: error instanceof SprocketError ? error.nodeId : id,
            message: tooDeep(error) ? TOO_DEEP : messageOf(error),
            ...(error instanceof SprocketError && error.notice && { notice: true }),
          });
        }
      };
      pump();
    });
  }

  /** Starts the `when Run clicked` (or, for a clone, `when I start as a clone`) scripts. */
  begin(event: "started" | "cloned" | "subsceneStarted" = "started"): void {
    if (this.state === "idle" || this.errors.length) return;
    const tasks = this.program.scripts
      .filter((script) => script.event.kind === event)
      .map((script) => this.createTask(script, []));
    if (!tasks.length) return;
    this.tasks.push(...tasks);
    if (this.state === "finished") this.state = "running";
  }

  /** Some script is mid-way through (waiting, looping or paused). */
  get busy(): boolean {
    return this.state === "paused" || this.tasks.some((task) => !task.done);
  }

  /** Keeps memory across an edit: variables with the same name and kind of value carry over. */
  adopt(from: Runtime): void {
    // Values made from an older record or class shape would break the new code.
    const shapes = (p: Program) =>
      JSON.stringify([
        p.records,
        (p.classes ?? []).map((c) => [
          c.name,
          c.extends,
          c.members.flatMap((m) => (m.kind === "field" && !m.static ? [m.name, m.type] : [])),
        ]),
      ]);
    if (shapes(from.program) !== shapes(this.program)) return;
    const before = new Map(from.program.globals.map((g) => [g.name, g]));
    for (const global of this.program.globals) {
      const old = before.get(global.name);
      if (!old || !from.globals.has(global.name) || !this.globals.has(global.name)) continue;
      if (JSON.stringify(old.type) !== JSON.stringify(global.type)) continue;
      const value = from.globals.get(global.name)!;
      if (sameShape(value, this.globals.get(global.name)!)) this.globals.set(global.name, value);
    }
  }

  get listening(): boolean {
    return this.program.scripts.some((script) =>
      ["signal", "extension", "key", "frame", "subsceneStarted"].includes(script.event.kind),
    );
  }

  get keys(): { scriptId: string; key: string; up: boolean }[] {
    return this.program.scripts.flatMap(({ id, event }) =>
      event.kind === "key" ? [{ scriptId: id, key: event.key, up: !!event.up }] : [],
    );
  }

  get hats(): { scriptId: string; extension: string; block: string; fields: ExtensionFields }[] {
    return this.program.scripts.flatMap(({ id, event }) =>
      event.kind === "extension" ? [{ scriptId: id, ...event }] : [],
    );
  }

  /** The scripts that are mid-way, with what their event passed them. */
  get running(): { scriptId: string; args: Value[] }[] {
    return this.tasks
      .filter((task) => !task.done && task.scriptId && !task.reporting && !task.tween)
      .map((task) => ({ scriptId: task.scriptId, args: task.args ?? [] }));
  }

  /** Starts scripts again from their top, after a live edit (see ADR 0008). */
  restart(runs: { scriptId: string; args: Value[] }[]): void {
    if (this.state === "idle" || this.errors.length) return;
    for (const { scriptId, args } of runs) {
      const script = this.program.scripts.find((s) => s.id === scriptId);
      if (script) this.tasks.push(this.createTask(script, args));
    }
    if (this.tasks.length && this.state === "finished") this.state = "running";
  }

  fire(scriptId: string): void {
    if (this.state === "idle" || this.state === "finished") return;
    const script = this.program.scripts.find((s) => s.id === scriptId);
    if (script) this.queue(this.createTask(script, []));
  }

  private queue(task: Task) {
    this.tasks.push(task);
    this.fresh.push(task);
  }

  /**
   * Runs the scripts a signal or key just started up to where they first pause, leaving the rest
   * where they are, so a handler reads a form before it's cleared even while another script waits.
   */
  runFresh(): void {
    const fresh = this.fresh;
    this.fresh = [];
    if (this.state !== "running") return;
    for (const task of fresh) {
      if (task.done || task.wakeAt > this.time + TIME_EPSILON) continue;
      if (this.runTask(task)) return;
    }
    this.keepSaved();
  }

  /** With `copy`, `node` is a prefab's name, and only the scripts that hear any copy of it run. */
  emit(node: string, signal: string, args: Value[] = [], copy?: Value): Handling[] {
    const started: Handling[] = [];
    if (this.state === "idle" || this.state === "finished") return started;
    for (const script of this.program.scripts) {
      const { event } = script;
      if (
        event.kind === "signal" &&
        event.node === node &&
        event.signal === signal &&
        fromCopies(event) === (copy !== undefined) &&
        (event.filter === undefined || args[0] === event.filter)
      ) {
        const task = this.createTask(script, copy === undefined ? args : [copy, ...args]);
        this.queue(task);
        started.push({
          state: () => (this.state === "finished" ? "stopped" : task.done ? "done" : "going"),
          cancel: () => void (task.done = true),
        });
      }
    }
    return started;
  }

  tick(dt: number): void {
    if (this.state !== "running") return;
    if (!this.roundActive) {
      this.time += dt;
      this.roundIndex = 0;
      this.roundActive = true;
      if (dt > 0) this.startFrame(dt);
    }
    this.continueRound();
  }

  // A frame script still going from an earlier frame (it waited) isn't started again.
  private startFrame(dt: number) {
    for (const script of this.program.scripts) {
      if (script.event.kind !== "frame") continue;
      if (this.tasks.some((task) => task.scriptId === script.id && !task.done && !task.tween))
        continue;
      this.tasks.push(this.createTask(script, [dt]));
    }
  }

  stop(): void {
    for (const asked of this.asking) asked.cancel();
    this.asking.clear();
    for (const cancel of this.reports) cancel();
    for (const task of this.tasks) task.done = true;
    this.tasks = [];
    this.fresh = [];
    this.roundIndex = 0;
    this.state = "finished";
  }

  pause(): void {
    if (this.state === "running") this.stepping = {};
  }

  resume(): void {
    if (this.state !== "paused") return;
    this.state = "running";
    this.currentNode = null;
    this.continueRound();
  }

  /** Runs on, and forgets a pause or a step that it hasn't reached yet. */
  runOn(): void {
    this.stepping = null;
    this.resume();
  }

  /** Runs to the next block, into a function it calls. */
  step(): void {
    if (this.state !== "paused") return;
    this.stepping = {};
    this.resume();
  }

  /** Runs to the next block at this level, finishing any function it calls first. */
  stepOver(): void {
    this.stepAt(0);
  }

  /** Runs until the current function returns, then pauses in what called it. */
  stepOut(): void {
    this.stepAt(-1);
  }

  private stepAt(by: number) {
    if (this.state !== "paused") return;
    const task = this.tasks[this.roundIndex];
    if (!task) return this.step();
    this.stepping = { task, depth: task.frames.length + by };
    this.resume();
  }

  // Step Over and Step Out wait for their task to come back up to the frame they started in;
  // a task that finishes first hands the pause to whatever runs next.
  private stepsHere(task: Task) {
    const at = this.stepping;
    if (!at) return false;
    if (at.depth === undefined || at.task?.done) return true;
    return task === at.task && task.frames.length <= at.depth;
  }

  /**
   * While paused, changes a variable: in a frame of the paused task (0 is the innermost), or a
   * script variable without one. False when there's no such variable.
   */
  setPausedVariable(name: string, value: Value, frame?: number): boolean {
    if (this.state !== "paused") return false;
    if (frame === undefined) {
      if (!this.globals.has(name)) return false;
      this.globals.set(name, value);
      this.keepSaved(name);
      return true;
    }
    const task = this.tasks[this.roundIndex];
    const scope = task?.frames[task.frames.length - 1 - frame]?.scopes.findLast((s) => s.has(name));
    if (!scope) return false;
    scope.set(name, value);
    return true;
  }

  /** A script variable's value, for another script reading it as a property of this node. */
  readGlobal(name: string): Value | undefined {
    this.setUpEarly();
    return this.globals.get(name);
  }

  writeGlobal(name: string, value: Value) {
    this.setUpEarly();
    if (!this.globals.has(name)) return;
    this.globals.set(name, value);
    this.keepSaved(name);
  }

  // Another script can reach this one before it starts; starting then keeps what it set.
  private setUpEarly() {
    if (this.state === "idle" && !this.early) this.early = this.setUp();
  }

  inspect(): Snapshot {
    const pausedTask = this.state === "paused" ? this.tasks[this.roundIndex] : undefined;
    const copy = valueCopier();
    const values = (entries: Iterable<[string, Value]>) =>
      Object.fromEntries([...entries].map(([name, value]) => [name, copy(value)]));
    return {
      time: this.time,
      globals: values(this.globals),
      tasks: this.tasks
        .filter((task) => !task.done)
        .map((task) => ({
          scriptId: task.scriptId,
          frames: task.frames.map((frame) => ({
            name: frame.name,
            locals: values(frame.scopes.flatMap((scope) => [...scope])),
          })),
          ...(task === pausedTask && { paused: true }),
        })),
    };
  }

  private continueRound() {
    this.fresh = [];
    while (this.roundIndex < this.tasks.length) {
      const task = this.tasks[this.roundIndex]!;
      if (!task.done && task.wakeAt <= this.time + TIME_EPSILON && this.runTask(task)) return;
      this.roundIndex++;
    }
    this.roundActive = false;
    this.keepSaved();
    this.tasks = this.tasks.filter((task) => !task.done);
    if (!this.tasks.length && !this.listening) this.state = "finished";
  }

  private runTask(task: Task): boolean {
    let steps = 0;
    let at = "";
    for (;;) {
      let result: IteratorResult<Signal, Flow>;
      try {
        result = task.run.next();
      } catch (error) {
        this.fail(task, tooDeep(error) ? new SprocketError(at, TOO_DEEP) : error);
        return false;
      }
      if (result.done) {
        task.done = true;
        return false;
      }
      const signal = result.value;
      switch (signal.kind) {
        case "step":
          at = signal.nodeId;
          if (++steps > this.maxSteps) {
            this.fail(
              task,
              new SprocketError(
                signal.nodeId,
                `This script ran ${this.maxSteps.toLocaleString("en-US")} steps without pausing, so it was stopped. A loop that never ends needs to pause: use "forever" (which pauses every frame) or add a "wait".`,
              ),
            );
            return false;
          }
          if (this.options.budget && --this.options.budget.left < 0) {
            this.fail(
              task,
              new SprocketError(
                signal.nodeId,
                `All the scripts together ran ${this.options.budget.steps.toLocaleString("en-US")} steps in one frame, so this one was stopped. Use fewer clones, or have long loops pause with "wait" or "forever".`,
              ),
            );
            return false;
          }
          if (this.breaksAt(task, signal.nodeId) || this.stepsHere(task)) {
            this.stepping = null;
            this.state = "paused";
            this.currentNode = signal.nodeId;
            return true;
          }
          break;
        case "wait":
          task.wakeAt = this.time + Math.max(0, signal.seconds);
          return false;
        case "frame":
          task.wakeAt = this.time;
          return false;
      }
    }
  }

  private breaksAt(task: Task, nodeId: string): boolean {
    if (!this.breakpoints.has(nodeId)) return false;
    const condition = this.conditions.get(nodeId);
    if (condition) {
      const held = this.evaluateNow(task, condition);
      // A condition that fails pauses, so the learner sees where.
      if (held.ok && held.value !== true) return false;
    }
    const log = this.logs.get(nodeId);
    if (!log) return true;
    this.onLog?.(this.evaluateNow(task, log));
    return false;
  }

  /** Works out an expression in one go, for the debugger; one that waits doesn't get to. */
  private evaluateNow(task: Task, expr: Expr): Report {
    const depth = task.frames.length;
    this.evaluating = true;
    try {
      if (!canYield(expr)) return { ok: true, value: this.evalSync(task, expr) };
      const run = this.evalExpr(task, expr);
      for (let signals = 0; signals < 10_000; signals++) {
        const result = run.next();
        if (result.done) return { ok: true, value: result.value };
      }
      run.return(undefined);
      return { ok: false, nodeId: expr.id, message: "This takes too long to work out." };
    } catch (error) {
      return { ok: false, nodeId: expr.id, message: messageOf(error) };
    } finally {
      this.evaluating = false;
      task.frames.length = depth;
    }
  }

  /** While paused, what an expression is in a frame of the paused task (0 is the innermost). */
  evaluatePaused(expr: Expr, frame = 0): Report | undefined {
    const task = this.state === "paused" ? this.tasks[this.roundIndex] : undefined;
    if (!task) return;
    const frames = task.frames.slice(0, Math.max(1, task.frames.length - frame));
    const report = this.evaluateNow({ ...task, frames }, expr);
    return report.ok ? { ok: true, value: valueCopier()(report.value) } : report;
  }

  /** What an expression is while the script runs, with only its script variables. Undefined when working it out could change the game. */
  evaluateLive(expr: Expr): Report | undefined {
    if (!onlyReads(expr)) return;
    const task: Task = {
      scriptId: "",
      run: undefined!,
      frames: [{ name: "script", scopes: [new Map()] }],
      wakeAt: 0,
      done: false,
      args: [],
      reporting: true,
    };
    const report = this.evaluateNow(task, expr);
    return report.ok ? { ok: true, value: valueCopier()(report.value) } : report;
  }

  private createTask(script: Script, args: Value[]): Task {
    const params = eventParams(script.event);
    const task: Task = {
      scriptId: script.id,
      run: undefined!,
      frames: [{ name: "script", scopes: [new Map(params.map((p, i) => [p.name, args[i]]))] }],
      wakeAt: 0,
      done: false,
      args,
    };
    task.run = this.runScript(task, script);
    return task;
  }

  private *runScript(task: Task, script: Script): Run {
    try {
      yield* this.execBlock(task, script.body);
    } catch (signal) {
      if (!(signal instanceof ReturnSignal)) throw signal;
    }
  }

  // A body runs as its own task, like a callback, seeing the variables around it.
  private bodyControl(task: Task, body: Stmt[]): BodyControl {
    return {
      run: (seconds = 0) => {
        const later: Task = {
          scriptId: task.scriptId,
          run: undefined!,
          frames: task.frames.map((f) => ({ ...f, scopes: [...f.scopes] })),
          wakeAt: this.time + seconds,
          done: false,
        };
        later.run = this.execBlock(later, body);
        this.tasks.push(later);
        return { cancel: () => (later.done = true) };
      },
    };
  }

  private *runExtension(
    task: Task,
    use: {
      id: string;
      extension: string;
      block: string;
      fields: ExtensionFields;
      args: Expr[];
      body: Stmt[];
      catchBody?: Stmt[];
    },
  ): Run<Value> {
    const args: Value[] = [];
    for (const arg of use.args)
      args.push(canYield(arg) ? yield* this.evalExpr(task, arg) : this.evalSync(task, arg));
    const { behaviorOf } = this.options;
    const behavior = behaviorOf
      ? behaviorOf(use.extension, use.block)
      : findBlock(use.extension, use.block)?.behavior;
    let state = this.blockState.get(use.id);
    if (!state) this.blockState.set(use.id, (state = {}));
    let stop: AbortController | undefined;
    let result: ReturnType<NonNullable<NonNullable<typeof behavior>["run"]>>;
    try {
      result = behavior?.run?.({
        fields: use.fields,
        args,
        time: this.time,
        state,
        body: this.bodyControl(task, use.body),
        catchBody: this.bodyControl(task, use.catchBody ?? []),
        get signal() {
          return (stop ??= new AbortController()).signal;
        },
      });
    } catch (error) {
      throw new SprocketError(use.id, messageOf(error));
    }
    // A block that returns nothing gives `void`, which reads as undefined.
    if (!(result instanceof Promise)) return result as Value;
    const settled: { done: boolean; value?: Value; error?: unknown } = { done: false };
    result.then(
      (value) => Object.assign(settled, { done: true, value }),
      (error: unknown) => Object.assign(settled, { done: true, error }),
    );
    try {
      while (!settled.done) yield { kind: "frame" };
    } finally {
      if (!settled.done) stop?.abort();
    }
    if (settled.error !== undefined) {
      const { error } = settled;
      throw new SprocketError(use.id, messageOf(error));
    }
    return settled.value;
  }

  private fail(task: Task, error: unknown) {
    if (!(error instanceof SprocketError)) throw error;
    task.done = true;
    const runtimeError = { nodeId: error.nodeId, message: error.message };
    this.errors.push(runtimeError);
    this.options.onError?.(runtimeError);
  }

  private *execBlock(task: Task, body: Stmt[]): Run<Flow> {
    const scopes = currentFrame(task).scopes;
    scopes.push(new Map());
    try {
      for (const stmt of body) {
        let flow: Flow;
        if (isPlain(stmt)) {
          yield { kind: "step", nodeId: stmt.id };
          flow = this.execPlain(task, stmt);
        } else flow = yield* this.execStmt(task, stmt);
        if (flow) return flow;
      }
    } finally {
      scopes.pop();
    }
  }

  // The same as execStmt, for statements that can't pause, without a generator per statement.
  private execPlain(task: Task, stmt: Stmt): Flow {
    switch (stmt.kind) {
      case "let":
        currentFrame(task).scopes.at(-1)!.set(stmt.name, this.evalSync(task, stmt.value));
        return;
      case "set": {
        const value = this.evalSync(task, stmt.value);
        const scope = this.scopeOf(task, stmt.name);
        scope.set(stmt.name, value);
        if (scope === this.globals) this.keepSaved(stmt.name);
        return;
      }
      case "setField": {
        const target = fieldsOf(this.evalSync(task, stmt.target), stmt.target.id);
        writeField(target, stmt.name, this.evalSync(task, stmt.value));
        return;
      }
      case "setIndex": {
        const list = asList(this.evalSync(task, stmt.target));
        const index = asNumber(this.evalSync(task, stmt.index));
        checkIndex(stmt.index.id, index, list.length);
        list[index] = this.evalSync(task, stmt.value);
        return;
      }
      case "setProp":
        this.sceneFor(stmt.id).set(stmt.node, stmt.name, this.evalSync(task, stmt.value));
        return;
      case "expr":
        this.evalSync(task, stmt.expr);
        return;
      case "break":
      case "continue":
        return stmt.kind;
    }
  }

  private *execStmt(task: Task, stmt: Stmt): Run<Flow> {
    yield { kind: "step", nodeId: stmt.id };
    switch (stmt.kind) {
      case "let": {
        const value = canYield(stmt.value)
          ? yield* this.evalExpr(task, stmt.value)
          : this.evalSync(task, stmt.value);
        const scopes = currentFrame(task).scopes;
        scopes[scopes.length - 1]!.set(stmt.name, value);
        return;
      }
      case "set": {
        const value = canYield(stmt.value)
          ? yield* this.evalExpr(task, stmt.value)
          : this.evalSync(task, stmt.value);
        const scope = this.scopeOf(task, stmt.name);
        scope.set(stmt.name, value);
        if (scope === this.globals) this.keepSaved(stmt.name);
        return;
      }
      case "setField": {
        const target = fieldsOf(
          canYield(stmt.target)
            ? yield* this.evalExpr(task, stmt.target)
            : this.evalSync(task, stmt.target),
          stmt.target.id,
        );
        const value = canYield(stmt.value)
          ? yield* this.evalExpr(task, stmt.value)
          : this.evalSync(task, stmt.value);
        writeField(target, stmt.name, value);
        return;
      }
      case "setStatic": {
        const value = canYield(stmt.value)
          ? yield* this.evalExpr(task, stmt.value)
          : this.evalSync(task, stmt.value);
        this.staticsOf(stmt.className, stmt.name).set(stmt.name, value);
        return;
      }
      case "super": {
        const args: Value[] = [];
        for (const arg of stmt.args)
          args.push(canYield(arg) ? yield* this.evalExpr(task, arg) : this.evalSync(task, arg));
        const { self, owner } = currentFrame(task);
        yield* this.construct(task, stmt.id, this.classes.get(owner!.extends!)!, args, self!);
        yield* this.setUpFields(task, owner!, self!);
        return;
      }
      case "setIndex": {
        const list = asList(
          canYield(stmt.target)
            ? yield* this.evalExpr(task, stmt.target)
            : this.evalSync(task, stmt.target),
        );
        const index = asNumber(yield* this.evalExpr(task, stmt.index));
        checkIndex(stmt.index.id, index, list.length);
        list[index] = canYield(stmt.value)
          ? yield* this.evalExpr(task, stmt.value)
          : this.evalSync(task, stmt.value);
        return;
      }
      case "setProp":
        this.sceneFor(stmt.id).set(
          stmt.node,
          stmt.name,
          canYield(stmt.value)
            ? yield* this.evalExpr(task, stmt.value)
            : this.evalSync(task, stmt.value),
        );
        return;
      case "tween": {
        const scene = this.sceneFor(stmt.id);
        const to = Number(yield* this.evalExpr(task, stmt.to));
        const seconds = Number(yield* this.evalExpr(task, stmt.seconds));
        const run = this.runTween(scene, stmt.node, stmt.name, to, seconds, stmt.ease);
        if (stmt.wait) {
          yield* run;
          return;
        }
        const later: Task = {
          scriptId: task.scriptId,
          run,
          frames: [{ name: "tween", scopes: [] }],
          wakeAt: this.time,
          done: false,
          tween: true,
        };
        this.tasks.push(later);
        return;
      }
      case "nodeCall": {
        const scene = this.sceneFor(stmt.id);
        if (!scene.call) throw new SprocketError(stmt.id, `This scene can't \`${stmt.name}\`.`);
        const args: Value[] = [];
        for (const arg of stmt.args ?? [])
          args.push(canYield(arg) ? yield* this.evalExpr(task, arg) : this.evalSync(task, arg));
        scene.call(stmt.node, stmt.name, args);
        return;
      }
      case "expr":
        if (canYield(stmt.expr)) yield* this.evalExpr(task, stmt.expr);
        else this.evalSync(task, stmt.expr);
        return;
      case "if": {
        const condition = canYield(stmt.condition)
          ? yield* this.evalExpr(task, stmt.condition)
          : this.evalSync(task, stmt.condition);
        return yield* this.execBlock(task, condition ? stmt.thenBody : stmt.elseBody);
      }
      case "while":
        while (
          canYield(stmt.condition)
            ? yield* this.evalExpr(task, stmt.condition)
            : this.evalSync(task, stmt.condition)
        ) {
          if ((yield* this.execBlock(task, stmt.body)) === "break") return;
          yield { kind: "step", nodeId: stmt.id };
        }
        return;
      case "repeat":
        // Matches the printed `for (let i = 0; i < times; i++)`, which re-reads `times` each time.
        for (let i = 0; ; i++) {
          const times = canYield(stmt.times)
            ? yield* this.evalExpr(task, stmt.times)
            : this.evalSync(task, stmt.times);
          if (!(i < asNumber(times))) return;
          if (i > 0) yield { kind: "step", nodeId: stmt.id };
          if ((yield* this.execBlock(task, stmt.body)) === "break") return;
        }
      case "count": {
        // Matches the printed `for (let i = from; i <= to; i++)`, which re-reads `to` each time.
        const step = stmt.mode === "down" ? -1 : 1;
        let first = true;
        for (let i = asNumber(yield* this.evalExpr(task, stmt.from)); ; i += step) {
          const to = asNumber(
            canYield(stmt.to) ? yield* this.evalExpr(task, stmt.to) : this.evalSync(task, stmt.to),
          );
          if (!(stmt.mode === "until" ? i < to : step > 0 ? i <= to : i >= to)) return;
          if (!first) yield { kind: "step", nodeId: stmt.id };
          first = false;
          const scopes = currentFrame(task).scopes;
          scopes.push(new Map([[stmt.item, i]]));
          try {
            if ((yield* this.execBlock(task, stmt.body)) === "break") return;
          } finally {
            scopes.pop();
          }
        }
      }
      case "break":
      case "continue":
        return stmt.kind;
      case "forEach": {
        const list = asList(
          canYield(stmt.list)
            ? yield* this.evalExpr(task, stmt.list)
            : this.evalSync(task, stmt.list),
        );
        // Like `for...of` on an array: items added during the loop are visited too.
        for (let i = 0; i < list.length; i++) {
          if (i > 0) yield { kind: "step", nodeId: stmt.id };
          const scopes = currentFrame(task).scopes;
          scopes.push(new Map([[stmt.item, list[i]]]));
          try {
            if ((yield* this.execBlock(task, stmt.body)) === "break") return;
          } finally {
            scopes.pop();
          }
        }
        return;
      }
      case "forever":
        for (;;) {
          if ((yield* this.execBlock(task, stmt.body)) === "break") return;
          yield { kind: "frame" };
        }
      case "extension":
        yield* this.runExtension(task, stmt);
        return;
      case "return": {
        const { value } = stmt;
        throw new ReturnSignal(
          value &&
            (canYield(value) ? yield* this.evalExpr(task, value) : this.evalSync(task, value)),
        );
      }
      case "clone":
        this.options.scene?.clone?.(stmt.node);
        return;
      case "changeScene": {
        const scene = this.options.scene;
        if (!scene?.changeScene)
          throw new SprocketError(stmt.id, "There's nowhere to go from here.");
        const name = stmt.to ? asText(yield* this.evalExpr(task, stmt.to)) : stmt.scene;
        scene.changeScene(name, stmt.transition);
        return;
      }
      case "subscene":
      case "switchSubscene": {
        const scene = this.options.scene;
        if (!scene?.switchSubscene)
          throw new SprocketError(stmt.id, "There are no subscenes here.");
        const to = stmt.kind === "subscene" ? stmt.action : yield* this.evalExpr(task, stmt.to);
        scene.switchSubscene(
          typeof to === "number" ? to : asText(to),
          stmt.kind === "switchSubscene" ? stmt.transition : undefined,
        );
        return;
      }
      case "playSound": {
        const name = asText(yield* this.evalExpr(task, stmt.sound));
        const playing = this.sceneFor(stmt.id).playSound?.(name);
        if (!playing) {
          const self = this.options.scene?.info.self;
          throw new SprocketError(
            stmt.sound.id,
            `There's no sound named \`${name}\`${self ? ` on ${self}` : ""}.`,
          );
        }
        if (stmt.wait) while (playing()) yield { kind: "frame" };
        return;
      }
      case "stopSound":
        this.sceneFor(stmt.id).stopSound?.(asText(yield* this.evalExpr(task, stmt.sound)));
        return;
      case "spawn": {
        const x = Number(yield* this.evalExpr(task, stmt.x));
        const y = Number(yield* this.evalExpr(task, stmt.y));
        this.options.scene?.spawn?.(
          stmt.scene,
          { x, y },
          yield* this.spawnValues(task, stmt.values),
        );
        return;
      }
      case "spawnIn":
        this.options.scene?.spawn?.(
          stmt.scene,
          { node: stmt.node },
          yield* this.spawnValues(task, stmt.values),
        );
        return;
      case "comment":
        return;
      case "deleteClone": {
        const scene = this.options.scene;
        if (!scene?.remove) return;
        scene.remove();
        this.stop();
        yield { kind: "frame" };
        return;
      }
    }
  }

  private *spawnValues(task: Task, values: FieldInit[] = []): Run<Record<string, Value>> {
    const out: Record<string, Value> = {};
    for (const { name, value } of values) writeField(out, name, yield* this.evalExpr(task, value));
    return out;
  }

  private *evalExpr(task: Task, expr: Expr): Run<Value> {
    if (!canYield(expr)) return this.evalSync(task, expr);
    switch (expr.kind) {
      case "unary": {
        const operand = yield* this.evalExpr(task, expr.operand);
        return expr.op === "not" ? !operand : -asNumber(operand);
      }
      case "conditional":
        return (yield* this.evalExpr(task, expr.condition))
          ? yield* this.evalExpr(task, expr.then)
          : yield* this.evalExpr(task, expr.otherwise);
      case "binary": {
        const left = canYield(expr.left)
          ? yield* this.evalExpr(task, expr.left)
          : this.evalSync(task, expr.left);
        if (expr.op === "and" && !left) return left;
        if (expr.op === "or" && left) return left;
        const right = canYield(expr.right)
          ? yield* this.evalExpr(task, expr.right)
          : this.evalSync(task, expr.right);
        if (expr.op === "and" || expr.op === "or") return right;
        return this.checkText(expr.id, binary(expr.op, left, right));
      }
      case "call": {
        const args: Value[] = [];
        for (const arg of expr.args)
          args.push(canYield(arg) ? yield* this.evalExpr(task, arg) : this.evalSync(task, arg));
        if (expr.name === "wait") {
          yield { kind: "wait", seconds: asNumber(args[0]) };
          return undefined;
        }
        if (expr.name === "nextFrame") {
          yield { kind: "frame" };
          return undefined;
        }
        if (expr.name === "confirm" || expr.name === "ask")
          return yield* this.question(task, expr.id, expr.name, asText(args[0]));
        const builtin = builtins[expr.name];
        if (builtin) return this.callBuiltin(expr.id, builtin, args);
        return yield* this.callFunction(task, expr.id, this.functions.get(expr.name)!, args);
      }
      case "list": {
        const items: Value[] = [];
        for (const item of expr.items) items.push(yield* this.evalExpr(task, item));
        return items;
      }
      case "record": {
        const record: RecordValue = {};
        for (const field of expr.fields)
          writeField(record, field.name, yield* this.evalExpr(task, field.value));
        return record;
      }
      case "field":
        return readField(
          fieldsOf(yield* this.evalExpr(task, expr.target), expr.target.id),
          expr.name,
        );
      case "index": {
        const target = asSequence(yield* this.evalExpr(task, expr.target));
        const index = asNumber(yield* this.evalExpr(task, expr.index));
        checkIndex(expr.index.id, index, target.length);
        return target[index];
      }
      case "isA": {
        const name = asText(yield* this.evalExpr(task, expr.node));
        return this.options.scene?.isA?.(name, expr.scene) ?? false;
      }
      case "extension":
        return yield* this.runExtension(task, { ...expr, body: [] });
      case "new": {
        const args: Value[] = [];
        for (const arg of expr.args)
          args.push(canYield(arg) ? yield* this.evalExpr(task, arg) : this.evalSync(task, arg));
        const object = new ObjectValue(expr.name);
        yield* this.construct(task, expr.id, this.classes.get(expr.name)!, args, object);
        return object;
      }
      case "method": {
        const self = yield* this.evalExpr(task, expr.target);
        const args: Value[] = [];
        for (const arg of expr.args)
          args.push(canYield(arg) ? yield* this.evalExpr(task, arg) : this.evalSync(task, arg));
        if (!(self instanceof ObjectValue))
          throw new SprocketError(expr.target.id, "There's no object here to call a method on.");
        const from =
          expr.target.kind === "parent" ? currentFrame(task).owner!.extends! : self.className;
        const found = this.findMethod(from, expr.name, false)!;
        return yield* this.callFunction(task, expr.id, found.method, args, self, found.owner);
      }
      case "staticCall": {
        const args: Value[] = [];
        for (const arg of expr.args)
          args.push(canYield(arg) ? yield* this.evalExpr(task, arg) : this.evalSync(task, arg));
        const found = this.findMethod(expr.className, expr.name, true)!;
        return yield* this.callFunction(task, expr.id, found.method, args, undefined, found.owner);
      }
    }
    return this.evalSync(task, expr);
  }

  private *question(
    task: Task,
    nodeId: string,
    kind: "confirm" | "ask",
    text: string,
  ): Run<boolean | string> {
    if (this.evaluating)
      throw new SprocketError(nodeId, "This has no value until someone answers it.");
    const asked: Asked | undefined = (task.questions ?? this.host)[kind]?.(text);
    if (!asked) return kind === "confirm" ? false : "";
    this.asking.add(asked);
    try {
      for (;;) {
        const answer = asked.answer();
        if (answer !== undefined) return answer;
        yield { kind: "frame" };
      }
    } finally {
      this.asking.delete(asked);
      asked.cancel();
    }
  }

  // The same as evalExpr, for expressions that can't pause, without a generator per node.
  private evalSync(task: Task, expr: Expr): Value {
    switch (expr.kind) {
      case "number":
      case "text":
      case "boolean":
        return expr.value;
      case "var": {
        const scope = this.scopeOf(task, expr.name);
        if (task.reporting && scope === this.globals && !scope.has(expr.name))
          throw new SprocketError(
            expr.id,
            `${expr.name} only has a value while its script is running.`,
            true,
          );
        return scope.get(expr.name);
      }
      case "unary": {
        const operand = this.evalSync(task, expr.operand);
        return expr.op === "not" ? !operand : -asNumber(operand);
      }
      case "conditional":
        return this.evalSync(task, expr.condition)
          ? this.evalSync(task, expr.then)
          : this.evalSync(task, expr.otherwise);
      case "binary": {
        const left = this.evalSync(task, expr.left);
        if (expr.op === "and") return left ? this.evalSync(task, expr.right) : left;
        if (expr.op === "or") return left ? left : this.evalSync(task, expr.right);
        return this.checkText(expr.id, binary(expr.op, left, this.evalSync(task, expr.right)));
      }
      case "call": {
        const args: Value[] = [];
        for (const arg of expr.args) args.push(this.evalSync(task, arg));
        return this.callBuiltin(expr.id, builtins[expr.name]!, args);
      }
      case "list": {
        const items: Value[] = [];
        for (const item of expr.items) items.push(this.evalSync(task, item));
        return items;
      }
      case "record": {
        const record: RecordValue = {};
        for (const field of expr.fields)
          writeField(record, field.name, this.evalSync(task, field.value));
        return record;
      }
      case "field":
        return readField(fieldsOf(this.evalSync(task, expr.target), expr.target.id), expr.name);
      case "index": {
        const target = asSequence(this.evalSync(task, expr.target));
        const index = asNumber(this.evalSync(task, expr.index));
        checkIndex(expr.index.id, index, target.length);
        return target[index];
      }
      case "prop":
        return this.sceneFor(expr.id).get(expr.node, expr.name);
      case "isA": {
        const name = asText(this.evalSync(task, expr.node));
        return this.options.scene?.isA?.(name, expr.scene) ?? false;
      }
      case "this":
      case "parent":
        return currentFrame(task).self;
      case "static":
        return this.staticsOf(expr.className, expr.name).get(expr.name);
      case "hole":
        // `start` refuses programs with holes; see `check`.
        throw new SprocketError(expr.id, "This slot is empty.");
      case "extension":
      case "new":
      case "method":
      case "staticCall":
        throw new Error(`A ${expr.kind} expression can pause, so it needs evalExpr.`);
    }
  }

  private callBuiltin(nodeId: string, builtin: Builtin, args: Value[]): Value {
    let result: Value;
    try {
      result = builtin.run(args, this.host);
    } catch (error) {
      if (error instanceof RangeError) throw new SprocketError(nodeId, error.message);
      throw error;
    }
    if (builtin === builtins.push && asList(args[0]!).length > this.maxList) {
      asList(args[0]!).pop();
      throw new SprocketError(
        nodeId,
        `This list grew past ${this.maxList.toLocaleString("en-US")} items, so the script was stopped. A loop that adds to a list needs a point where it stops adding.`,
      );
    }
    return result;
  }

  private checkText(nodeId: string, value: Value): Value {
    if (typeof value !== "string" || value.length <= this.maxText) return value;
    throw new SprocketError(
      nodeId,
      `This text grew past ${this.maxText.toLocaleString("en-US")} characters, so the script was stopped. A loop that joins text needs a point where it stops.`,
    );
  }

  private enter(task: Task, nodeId: string, name: string) {
    if (task.frames.length < this.maxDepth) return;
    throw new SprocketError(
      nodeId,
      `"${name}" called itself ${this.maxDepth.toLocaleString("en-US")} times without finishing, so the script was stopped. A function that calls itself needs a case where it stops calling itself (an "if" that returns).`,
    );
  }

  private *callFunction(
    task: Task,
    nodeId: string,
    fn: FunctionDecl,
    args: Value[],
    self?: ObjectValue,
    owner?: ClassDecl,
  ): Run<Value> {
    this.enter(task, nodeId, fn.name);
    task.frames.push({
      name: owner ? `${owner.name}.${fn.name}` : fn.name,
      scopes: [new Map(fn.params.map((p, i) => [p.name, i < args.length ? args[i] : p.default]))],
      self,
      owner,
    });
    try {
      yield* this.execBlock(task, fn.body);
      return undefined;
    } catch (signal) {
      if (signal instanceof ReturnSignal) return signal.value;
      throw signal;
    } finally {
      task.frames.pop();
    }
  }

  private *construct(
    task: Task,
    nodeId: string,
    decl: ClassDecl,
    args: Value[],
    self: ObjectValue,
  ): Run {
    this.enter(task, nodeId, `new ${decl.name}`);
    const init = constructorOf(decl);
    if (!init) {
      const parent = decl.extends && this.classes.get(decl.extends);
      if (parent) yield* this.construct(task, nodeId, parent, args, self);
      yield* this.setUpFields(task, decl, self);
      return;
    }
    task.frames.push({
      name: `${decl.name} constructor`,
      scopes: [new Map(init.params.map((p, i) => [p.name, i < args.length ? args[i] : p.default]))],
      self,
      owner: decl,
    });
    try {
      // A subclass sets up its fields once "super" has run.
      if (!decl.extends) yield* this.setUpFields(task, decl, self);
      yield* this.execBlock(task, init.body);
    } catch (signal) {
      if (!(signal instanceof ReturnSignal)) throw signal;
    } finally {
      task.frames.pop();
    }
  }

  private *setUpFields(task: Task, decl: ClassDecl, self: ObjectValue): Run {
    task.frames.push({ name: `${decl.name} fields`, scopes: [], self, owner: decl });
    try {
      for (const member of decl.members) {
        if (member.kind !== "field" || member.static) continue;
        const value = member.value ? yield* this.evalExpr(task, member.value) : undefined;
        writeField(self.fields, member.name, value);
      }
    } finally {
      task.frames.pop();
    }
  }

  private findMethod(
    className: string,
    name: string,
    isStatic: boolean,
  ): { method: MethodDecl; owner: ClassDecl } | undefined {
    for (
      let decl = this.classes.get(className);
      decl;
      decl = decl.extends ? this.classes.get(decl.extends) : undefined
    ) {
      const method = decl.members.find(
        (m): m is MethodDecl => m.kind === "method" && m.name === name && m.static === isStatic,
      );
      if (method) return { method, owner: decl };
    }
  }

  private staticsOf(className: string, name: string): Map<string, Value> {
    for (
      let decl = this.classes.get(className);
      decl;
      decl = decl.extends ? this.classes.get(decl.extends) : undefined
    ) {
      const statics = this.statics.get(decl.name);
      if (statics?.has(name)) return statics;
    }
    return this.statics.get(className) ?? new Map();
  }

  // A newer tween of the same prop takes over from an older one, which stops where it is.
  private *runTween(
    scene: SceneHost,
    node: string,
    prop: string,
    to: number,
    seconds: number,
    ease: Ease,
  ): Run {
    const key = `${node}\u0000${prop}`;
    const token = {};
    this.tweens.set(key, token);
    const start = Number(scene.get(node, prop));
    const from = Number.isFinite(start) ? start : to;
    const began = this.time;
    try {
      for (;;) {
        const t = seconds > 0 ? (this.time - began + TIME_EPSILON) / seconds : 1;
        scene.set(node, prop, t >= 1 ? to : from + (to - from) * easeAt(ease, t));
        if (t >= 1) return;
        yield { kind: "frame" };
        if (this.tweens.get(key) !== token) return;
      }
    } finally {
      if (this.tweens.get(key) === token) this.tweens.delete(key);
    }
  }

  private sceneFor(nodeId: string): SceneHost {
    if (!this.options.scene)
      throw new SprocketError(nodeId, "This program isn't attached to a scene.");
    return this.options.scene;
  }

  private scopeOf(task: Task, name: string): Map<string, Value> {
    const scopes = task.frames.length ? currentFrame(task).scopes : [];
    for (let i = scopes.length - 1; i >= 0; i--) {
      if (scopes[i]!.has(name)) return scopes[i]!;
    }
    return this.globals;
  }
}

const plain = new WeakMap<Stmt, boolean>();

/** Whether running this only takes its one step: `execPlain` has every kind here. */
function isPlain(stmt: Stmt): boolean {
  let known = plain.get(stmt);
  if (known === undefined) plain.set(stmt, (known = !mayPause(stmt)));
  return known;
}

function mayPause(stmt: Stmt): boolean {
  switch (stmt.kind) {
    case "let":
    case "set":
    case "setProp":
      return canYield(stmt.value);
    case "setField":
      return canYield(stmt.target) || canYield(stmt.value);
    case "setIndex":
      return canYield(stmt.target) || canYield(stmt.index) || canYield(stmt.value);
    case "expr":
      return canYield(stmt.expr);
    case "comment":
    case "break":
    case "continue":
      return false;
    default:
      return true;
  }
}

const yields = new WeakMap<Expr, boolean>();

/** Whether evaluating this can pause or run statements: it calls a function, `wait`, or a block. */
function canYield(expr: Expr): boolean {
  let known = yields.get(expr);
  if (known === undefined) yields.set(expr, (known = mayYield(expr)));
  return known;
}

function mayYield(expr: Expr): boolean {
  switch (expr.kind) {
    case "number":
    case "text":
    case "boolean":
    case "var":
    case "prop":
    case "this":
    case "parent":
    case "static":
    case "hole":
      return false;
    case "unary":
      return canYield(expr.operand);
    case "conditional":
      return canYield(expr.condition) || canYield(expr.then) || canYield(expr.otherwise);
    case "binary":
      return canYield(expr.left) || canYield(expr.right);
    case "call": {
      const builtin = builtins[expr.name];
      return !builtin || !!builtin.async || expr.name === "wait" || expr.args.some(canYield);
    }
    case "list":
      return expr.items.some(canYield);
    case "record":
      return expr.fields.some((field) => canYield(field.value));
    case "field":
      return canYield(expr.target);
    case "index":
      return canYield(expr.target) || canYield(expr.index);
    case "isA":
      return canYield(expr.node);
    case "extension":
    case "new":
    case "method":
    case "staticCall":
      return true;
  }
}

function fieldsOf(value: Value, nodeId: string): RecordValue {
  if (value instanceof CopyValue && value.host.gone())
    throw new SprocketError(
      nodeId,
      `This ${value.className} was removed. Read what you need from it before removing it.`,
    );
  return value instanceof ObjectValue ? value.fields : (value as RecordValue);
}

// A field can have any name, and `__proto__` or `constructor` would reach the page's own objects.
const readField = (fields: RecordValue, name: string): Value =>
  Object.hasOwn(fields, name) ? fields[name] : undefined;

function writeField(fields: RecordValue, name: string, value: Value) {
  if (name === "__proto__")
    Object.defineProperty(fields, name, {
      value,
      writable: true,
      enumerable: true,
      configurable: true,
    });
  else fields[name] = value;
}

function currentFrame(task: Task): Frame {
  if (!task.frames.length) task.frames.push({ name: "setup", scopes: [] });
  return task.frames[task.frames.length - 1]!;
}

function drain<T>(run: Run<T>, done: (value: T) => void) {
  for (;;) {
    const result = run.next();
    if (result.done) return done(result.value);
  }
}

function checkIndex(nodeId: string, index: number, length: number) {
  if (!Number.isInteger(index))
    throw new SprocketError(nodeId, `A position must be a whole number, but got ${index}.`);
  if (index < 0 || index >= length) throw new SprocketError(nodeId, outOfRange(index, length));
}

function binary(
  op: Exclude<Extract<Expr, { kind: "binary" }>["op"], "and" | "or">,
  left: Value,
  right: Value,
): Value {
  const a = asNumber(left);
  const b = asNumber(right);
  switch (op) {
    case "+":
      return a + b;
    case "-":
      return a - b;
    case "*":
      return a * b;
    case "/":
      return a / b;
    case "%":
      return a % b;
    case "&":
      return a & b;
    case "|":
      return a | b;
    case "^":
      return a ^ b;
    case "<<":
      return a << b;
    case ">>":
      return a >> b;
    case "==":
      return left === right;
    case "!=":
      return left !== right;
    case "<":
      return a < b;
    case ">":
      return a > b;
    case "<=":
      return a <= b;
    case ">=":
      return a >= b;
  }
}

const TOO_DEEP =
  "This went too deep for the computer to keep track of (too many calls inside calls), so the script was stopped.";

function tooDeep(error: unknown) {
  return error instanceof RangeError && /call stack/i.test(error.message);
}

function messageOf(error: unknown) {
  if (error instanceof Error) return error.message;
  return typeof error === "string" ? error : "The extension's block failed.";
}

function sameShape(a: Value, b: Value): boolean {
  if (Array.isArray(a) || Array.isArray(b)) return Array.isArray(a) && Array.isArray(b);
  if (a === null || b === null || typeof a !== "object" || typeof b !== "object")
    return typeof a === typeof b;
  return a.constructor === b.constructor;
}

const RUNS_CODE = new Set(["method", "staticCall", "new", "extension"]);

/** Whether an expression changes nothing, so it can be worked out again and again. */
function onlyReads(value: unknown): boolean {
  if (!value || typeof value !== "object") return true;
  if (Array.isArray(value)) return value.every(onlyReads);
  if ("kind" in value) {
    if (RUNS_CODE.has(String(value.kind))) return false;
    if (value.kind === "call" && !("name" in value && READS.has(String(value.name)))) return false;
  }
  return Object.values(value).every(onlyReads);
}
