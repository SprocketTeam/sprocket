import {
  check,
  defineExtension,
  findExtension,
  registerExtension,
  Runtime,
  StepBudget,
  type BlockBehavior,
  type Value,
} from "@sprocket/lang";
import { NETWORKING_BLOCKS } from "./blocks.ts";
import type { Socket } from "./client.ts";
import { serverScene, type ServerFile } from "./serverFile.ts";
import {
  isKey,
  isShared,
  MAX_MATCH_KEYS,
  MAX_PLAYER_KEYS,
  type ClientMessage,
  type Refusal,
  type RoomRules,
  type Said,
  type ServerMessage,
  type Shared,
  type Values,
} from "./protocol.ts";
import {
  connected,
  disconnected,
  LIMITS,
  manage,
  received,
  refuse,
  sharedBy,
  sweep,
  type Connection,
  type ConnectionState,
  type RoomHost,
  type RoomRecord,
} from "./room.ts";

// A match (ADR 0067): a room whose values are set by the project's own scripts, running here, instead
// of by a player. The scripts come from people we don't know, so everything they can use up is limited.

const NETWORKING = "sprocket.networking";

/** Times a second the scripts run and players hear what changed. */
export const TICKS = 20;

export const MATCH_LIMITS = {
  players: 16,
  /** Steps for all the scripts together, each tick. */
  steps: 20_000,
  callDepth: 100,
  listLength: 2_000,
  textLength: 1_000,
  /** Roughly, in bytes: every variable the scripts keep. */
  memory: 1_000_000,
  /** Scripts waiting at once. */
  tasks: 500,
  /** Things that happened and weren't handled yet. */
  events: 500,
  /** Messages the scripts send in a tick. */
  says: 50,
  /** Ticks in a row that used every step before the match ends. */
  slowTicks: 40,
  /** Seconds without anyone. */
  empty: 30,
  /** Seconds a player can do nothing. */
  idle: 600,
  /** Seconds a match can last. */
  life: 2 * 60 * 60,
  /** Characters of the scripts, as JSON. */
  program: 500_000,
  files: 10,
};

// A name like this in a script made by hand could reach past its own values.
const UNSAFE = new Set(["__proto__", "constructor", "prototype"]);

/** The scripts from a shared project's JSON, or undefined when they aren't what the studio makes. */
export function readServerFiles(json: string): ServerFile[] | undefined {
  if (json.length > MATCH_LIMITS.program) return undefined;
  try {
    const files = JSON.parse(json, (key, value: unknown) => {
      if (UNSAFE.has(key) || (key !== "value" && typeof value === "string" && UNSAFE.has(value)))
        throw new Error("Unsafe name");
      // How the studio writes numbers JSON has no way to.
      const special = (value as { $number?: unknown } | null)?.$number;
      return typeof special === "string" ? Number(special) : value;
    }) as ServerFile[];
    const good =
      Array.isArray(files) &&
      files.length <= MATCH_LIMITS.files &&
      files.every(
        ({ name, program }) =>
          typeof name === "string" &&
          [program?.globals, program?.records, program?.functions, program?.scripts].every(
            Array.isArray,
          ),
      );
    return good ? files : undefined;
  } catch {
    return undefined;
  }
}

/** The checker needs the blocks' definitions, which the studio already has. */
function knowBlocks() {
  if (findExtension(NETWORKING)) return;
  registerExtension(
    defineExtension({
      id: NETWORKING,
      name: "Networking",
      version: "1.0.0",
      publisher: "Sprocket Team",
      description: "",
      module: "@sprocket/networking",
      permissions: ["blocks"],
      contributes: { blocks: NETWORKING_BLOCKS },
      behaviors: {},
    }),
  );
}

function sizeOf(value: unknown, most: number, seen = new Set<object>()): number {
  if (typeof value === "string") return 16 + value.length * 2;
  if (typeof value !== "object" || value === null) return 8;
  if (seen.has(value)) return 8;
  seen.add(value);
  let size = 32;
  for (const [key, item] of Object.entries(value)) {
    size += key.length + sizeOf(item, most - size, seen);
    if (size > most) break;
  }
  return size;
}

type Happened =
  | { type: "onPlayerJoin" | "onPlayerLeave" | "onPlayerDrop"; player: number }
  | { type: "onPlayerValue"; player: number; key: string }
  | { type: "onRoomValue"; key: string }
  | { type: "onMessage"; from: number; said: Said };

export interface MatchOptions {
  connections: () => Connection[];
  now?: () => number;
  /** `allowsName` in `RoomHost`. */
  allowsName?: (name: string) => boolean;
  print?: (file: string, text: string) => void;
  error?: (file: string, message: string, nodeId: string) => void;
}

const typed = (value: Shared | undefined, otherwise: Value): Value =>
  value !== undefined && typeof value === typeof otherwise ? value : otherwise;

export class Match {
  /** Why it ended; everyone who comes now is refused with it. */
  ended: Refusal | undefined;
  readonly problems: string[] = [];

  private readonly openedAt: number;
  private record: RoomRecord;
  private readonly runtimes: { file: ServerFile; runtime: Runtime }[] = [];
  private readonly budget = new StepBudget(MATCH_LIMITS.steps);
  private events: Happened[] = [];
  private got: { from: number; value: Shared } = { from: 0, value: "" };
  private changed = 0;
  private roomChanges: Values = {};
  private playerChanges: Record<number, Values> = {};
  private says: (Said & { to?: number })[] = [];
  private rules: (RoomRules & { remove?: number })[] = [];
  private lastActive = new Map<number, number>();
  private lastTick: number;
  private emptySince: number;
  private slow = 0;
  private ticks = 0;
  private readonly host: RoomHost;

  constructor(
    files: ServerFile[],
    private readonly options: MatchOptions,
  ) {
    knowBlocks();
    const now = this.now();
    this.openedAt = this.lastTick = this.emptySince = now;
    this.record = { openedAt: now, host: 0, members: [], values: {} };
    this.host = {
      connections: options.connections,
      load: () => this.record,
      save: (record) => void (this.record = record),
      now: () => this.now(),
      ...(options.allowsName && { allowsName: options.allowsName }),
      limits: { ...LIMITS, players: MATCH_LIMITS.players, keepPlace: 60 },
      server: {
        joined: (player) => {
          this.lastActive.set(player, this.now());
          this.happened({ type: "onPlayerJoin", player });
        },
        left: (player) => {
          this.lastActive.delete(player);
          this.happened({ type: "onPlayerLeave", player });
        },
        dropped: (player) => this.happened({ type: "onPlayerDrop", player }),
        shared: (player, key) => {
          this.lastActive.set(player, this.now());
          this.happened({ type: "onPlayerValue", player, key });
        },
        message: (from, said) => {
          this.lastActive.set(from, this.now());
          this.happened({ type: "onMessage", from, said });
        },
      },
    };
    for (const file of files) this.load(file);
    if (!this.runtimes.length || this.problems.length) this.ended = "broken";
    else for (const { runtime } of this.runtimes) runtime.begin("started");
  }

  private now() {
    return this.options.now?.() ?? Date.now();
  }

  private load(file: ServerFile) {
    try {
      const scene = serverScene(file.name, file.game);
      const { diagnostics } = check(file.program, scene);
      if (diagnostics.length) {
        this.problems.push(...diagnostics.map((d) => `${file.name}.ts: ${d.message}`));
        return;
      }
      const runtime = new Runtime(file.program, {
        diagnostics,
        scene: { info: scene, get: () => undefined, set: () => {} },
        print: (text) => this.options.print?.(file.name, text),
        onError: ({ message, nodeId }) => this.options.error?.(file.name, message, nodeId),
        maxStepsPerTick: MATCH_LIMITS.steps,
        maxCallDepth: MATCH_LIMITS.callDepth,
        maxListLength: MATCH_LIMITS.listLength,
        maxTextLength: MATCH_LIMITS.textLength,
        budget: this.budget,
        behaviorOf: (extension, block) =>
          extension === NETWORKING ? this.behaviors[block] : undefined,
      });
      this.budget.refill();
      runtime.start({ quiet: true });
      this.runtimes.push({ file, runtime });
    } catch {
      this.problems.push(`${file.name}.ts can't run.`);
    }
  }

  private member(player: number) {
    return this.record.members.find(
      (m) => m.number === player && (m.connection !== undefined || m.shown),
    );
  }

  /** What the scripts set wins over what the player says about themselves. */
  private valueOf(player: number, key: string): Shared | undefined {
    const member = this.member(player);
    if (!member) return undefined;
    if (Object.hasOwn(member.given, key)) return member.given[key];
    const own = sharedBy(member, this.options.connections());
    return Object.hasOwn(own, key) ? own[key] : undefined;
  }

  private setRoom(key: string, value: Shared) {
    const { values } = this.record;
    if (!isKey(key) || !isShared(value) || values[key] === value) return;
    if (!Object.hasOwn(values, key) && Object.keys(values).length >= MAX_MATCH_KEYS)
      throw new Error(`A match can keep ${MAX_MATCH_KEYS} room values. Use fewer names.`);
    values[key] = value;
    this.roomChanges[key] = value;
    this.happened({ type: "onRoomValue", key });
  }

  private give(player: number, key: string, value: Shared) {
    const member = this.member(player);
    if (!member || !isKey(key) || !isShared(value) || member.given[key] === value) return;
    if (!Object.hasOwn(member.given, key) && Object.keys(member.given).length >= MAX_PLAYER_KEYS)
      throw new Error(`A player can have ${MAX_PLAYER_KEYS} values. Use fewer names.`);
    member.given[key] = value;
    (this.playerChanges[player] ??= {})[key] = value;
    this.happened({ type: "onPlayerValue", player, key });
  }

  private say(name: string, value: Shared, to?: number) {
    if (!isKey(name) || !isShared(value) || this.says.length >= MATCH_LIMITS.says) return;
    this.says.push({ name, value, ...(to !== undefined && { to }) });
  }

  private rule(change: RoomRules & { remove?: number }) {
    if (this.rules.length < 50) this.rules.push(change);
  }

  private readonly behaviors: Record<string, BlockBehavior> = (() => {
    const run = (action: (...args: never[]) => Value | void): BlockBehavior => ({
      run: ({ args }) => action(...(args as never[])),
    });
    const present = () => this.record.members.filter((m) => m.connection !== undefined || m.shown);
    const seconds = (typedIn: number) => Math.max(0, typedIn || 0);
    return {
      isHost: run(() => true),
      playerCount: run(() => present().length),
      playerNumbers: run(() =>
        present()
          .map((m) => m.number)
          .sort((a, b) => a - b),
      ),
      playerHere: run((player: number) => !!this.member(player)),
      playerConnected: run((player: number) => this.member(player)?.connection !== undefined),
      playerName: run((player: number) => this.member(player)?.name ?? ""),
      playerId: run((player: number) => this.member(player)?.id ?? ""),
      playerValue: run((key: string, player: number, otherwise: Shared) =>
        typed(this.valueOf(player, key), otherwise),
      ),
      setPlayerValue: run((key: string, player: number, value: Shared) =>
        this.give(player, key, value),
      ),
      roomValue: run((key: string, otherwise: Shared) =>
        typed(
          Object.hasOwn(this.record.values, key) ? this.record.values[key] : undefined,
          otherwise,
        ),
      ),
      roomValueAlone: run((key: string) =>
        Object.hasOwn(this.record.values, key) ? this.record.values[key]! : "",
      ),
      setRoomValue: run((key: string, value: Shared) => this.setRoom(key, value)),
      roomTimer: run(() => (this.now() - this.openedAt) / 1000),
      sendMessage: run((name: string, value: Shared) => this.say(name, value)),
      sendMessageTo: run((name: string, value: Shared, player: number) =>
        this.say(name, value, player),
      ),
      messageValue: run((otherwise: Shared) => typed(this.got.value, otherwise)),
      messageFrom: run(() => this.got.from),
      changedPlayer: run(() => this.changed),
      lockRoom: run(() => this.rule({ locked: true })),
      unlockRoom: run(() => this.rule({ locked: false })),
      setRoomSize: run((size: number) => this.rule({ size: Math.max(1, Math.round(size) || 1) })),
      removePlayer: run((player: number) => {
        if (this.member(player)) this.rule({ remove: player });
      }),
      keepDropped: run((keep: boolean) => this.rule({ keepDropped: keep })),
      keepPlaces: run((time: number) => this.rule({ keepPlace: seconds(time) })),
    };
  })();

  private happened(event: Happened) {
    // Join and leave always count, or a script would lose track of who's here.
    const must = event.type === "onPlayerJoin" || event.type === "onPlayerLeave";
    if (must || this.events.length < MATCH_LIMITS.events) this.events.push(event);
  }

  connect(connection: Connection) {
    connected(this.host, connection);
    if (this.ended) void refuse(connection, this.ended);
  }

  async receive(connection: Connection, message: ClientMessage) {
    if (this.ended) return refuse(connection, this.ended);
    return received(this.host, connection, message);
  }

  disconnect(connection: Connection) {
    return disconnected(this.host, connection);
  }

  /** One tick; the caller's timer runs it `TICKS` times a second until `ended`. */
  async tick(): Promise<void> {
    if (this.ended) return;
    const now = this.now();
    const passed = Math.min(0.25, Math.max(0.001, (now - this.lastTick) / 1000));
    this.lastTick = now;
    this.ticks++;
    this.budget.refill();
    this.handle();
    for (const { runtime } of this.runtimes) runtime.tick(passed);
    this.slow = this.budget.left <= 0 ? this.slow + 1 : 0;
    if (this.slow >= MATCH_LIMITS.slowTicks) return this.end("broken");
    if (this.ticks % 4 === 0 && !this.fits()) return this.end("broken");
    await this.send();
    if (this.ticks % TICKS === 0) await this.tidy(now);
  }

  private handle() {
    const events = this.events;
    this.events = [];
    for (const [i, event] of events.entries()) {
      if (this.budget.left <= 0) {
        this.events = [...events.slice(i), ...this.events];
        return;
      }
      if (event.type === "onMessage") this.got = { from: event.from, value: event.said.value };
      else if ("player" in event) this.changed = event.player;
      for (const { runtime } of this.runtimes) {
        const heard = runtime.hats.filter(
          (hat) =>
            hat.extension === NETWORKING &&
            hat.block === event.type &&
            (event.type !== "onMessage" || String(hat.fields.NAME) === event.said.name) &&
            (!("key" in event) || String(hat.fields.KEY) === event.key),
        );
        for (const hat of heard) runtime.fire(hat.scriptId);
        if (heard.length) runtime.runFresh();
      }
    }
  }

  private fits() {
    let left = MATCH_LIMITS.memory;
    let tasks = 0;
    for (const { runtime } of this.runtimes) {
      const state = runtime.inspect();
      tasks += state.tasks.length;
      left -= sizeOf(state, left);
      if (left <= 0 || tasks > MATCH_LIMITS.tasks) return false;
    }
    return true;
  }

  private async send() {
    const { roomChanges, playerChanges, says, rules } = this;
    this.roomChanges = {};
    this.playerChanges = {};
    this.says = [];
    this.rules = [];
    const lines = this.options.connections().filter((c) => c.state?.number);
    const tell = async (connection: Connection, message: ServerMessage) => {
      try {
        await connection.send(message);
      } catch {
        // It closed; its own close event tidies up.
      }
    };
    const room = Object.keys(roomChanges).length > 0;
    const players = Object.keys(playerChanges).length > 0;
    if (room || players)
      await Promise.all(
        lines.map((c) =>
          tell(c, {
            type: "sync",
            ...(room && { room: roomChanges }),
            ...(players && { players: playerChanges }),
          }),
        ),
      );
    if (says.length)
      await Promise.all(
        lines.map(async (c) => {
          const messages = says
            .filter((m) => m.to === undefined || m.to === c.state?.number)
            .map(({ name, value }) => ({ name, value }));
          if (messages.length) await tell(c, { type: "said", from: 0, messages });
        }),
      );
    for (const change of rules) await manage(this.host, change, 0);
  }

  private async tidy(now: number) {
    await sweep(this.host);
    for (const [player, at] of this.lastActive) {
      if (now - at < MATCH_LIMITS.idle * 1000) continue;
      const connection = this.options.connections().find((c) => c.state?.number === player);
      this.lastActive.delete(player);
      if (connection) await refuse(connection, "idle");
    }
    if (this.record.members.some((m) => m.connection !== undefined)) this.emptySince = now;
    if (now - this.emptySince > MATCH_LIMITS.empty * 1000) return this.end("over");
    if (now - this.openedAt > MATCH_LIMITS.life * 1000) return this.end("over");
  }

  async end(why: Refusal) {
    if (this.ended) return;
    this.ended = why;
    for (const { runtime } of this.runtimes) runtime.stop();
    await Promise.all(this.options.connections().map((c) => refuse(c, why)));
  }

  get empty() {
    return !this.record.members.some((m) => m.connection !== undefined);
  }
}

/** A match in this page, for one player: what Run in the studio plays. */
export function localMatch(files: ServerFile[], options: Omit<MatchOptions, "connections"> = {}) {
  const lines = new Set<Connection>();
  const match = new Match(files, { ...options, connections: () => [...lines] });
  const timer = setInterval(() => void match.tick(), 1000 / TICKS);
  const stop = () => {
    clearInterval(timer);
    void match.end("over");
  };
  const open = (): Socket => {
    let state: ConnectionState | undefined;
    let closed = false;
    const end = () => {
      if (closed) return;
      closed = true;
      lines.delete(connection);
      void match.disconnect(connection);
      queueMicrotask(() => socket.onclose?.());
    };
    const connection: Connection = {
      id: crypto.randomUUID(),
      get state() {
        return state;
      },
      setState: (next) => void (state = structuredClone(next)),
      // As text, so nothing here is shared with the game's copy.
      send: async (message) => {
        const data = JSON.stringify(message);
        queueMicrotask(() => {
          if (!closed) socket.onmessage?.({ data });
        });
      },
      // After what was just sent, as a real socket does.
      close: () => queueMicrotask(end),
    };
    const socket: Socket = {
      onopen: null,
      onmessage: null,
      onclose: null,
      send: (text) => {
        if (!closed) void match.receive(connection, JSON.parse(text) as ClientMessage);
      },
      close: end,
    };
    queueMicrotask(() => {
      if (closed) return;
      lines.add(connection);
      match.connect(connection);
      socket.onopen?.();
    });
    return socket;
  };
  return { match, open, stop };
}
