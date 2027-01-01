import {
  cleanCode,
  cleanId,
  cleanName,
  cleanOwnCode,
  isKey,
  isShared,
  MAX_PLAYERS,
  MAX_SAYS,
  makeCode,
  PROTOCOL,
  type ClientMessage,
  type PlayerInfo,
  type Refusal,
  type RoomRules,
  type Said,
  type ServerMessage,
  type Shared,
  type Values,
} from "./protocol.ts";

/** What the client needs of a WebSocket, so tests can stand in for one. */
export interface Socket {
  send(text: string): void;
  close(): void;
  onopen: (() => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: (() => void) | null;
}

/**
 * `server` is the start of a server's address, or empty for Sprocket's own. With `match`, the code
 * is the number of one of that shared project's matches.
 */
export type OpenSocket = (code: string, server: string, match?: string) => Socket;

/** Where a project's matches run: the shared project and its version, or a match in this page. */
export type MatchPlace = { share: string; version: number } | { open: () => Socket };

/** The most matches of one project at once. */
export const MAX_MATCHES = 10;

/** Keeps the secret behind a player ID on this device, so the same player can come back later. */
export interface Secrets {
  get(key: string): string | null;
  set(key: string, secret: string): void;
}

/** `crypto.randomUUID` is missing on pages without https, like a game on a school's own network. */
function newSession(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-");
}

/** Changes go out together, about 12 times a second; games smooth out what's between. */
export const SEND_EVERY = 80;
/** How far behind `smooth` runs, so the next value is usually here already. */
const SMOOTH_DELAY = 120;
const PING_EVERY = 5000;
const NO_ANSWER = 6000;
const NO_ANSWER_OFFLINE = 1500;
const CONNECT_WITHIN = 8000;
export const RETRY_FOR = 60;
/** A public room waits this long to hear whether it's on the list. */
const PUBLIC_WITHIN = 7000;
const RETRY_AFTER = [250, 500, 1000, 2000, 4000];

export const PROBLEMS: Record<
  | Refusal
  | "notAllowed"
  | "noMatches"
  | "allFull"
  | "code"
  | "ownCode"
  | "ownServer"
  | "server"
  | "offline"
  | "lost",
  string
> = {
  missing: "There's no room with that code.",
  taken: "There's already a room with that code.",
  id: "Someone in that room already has that player ID.",
  ownCode: "A room code has up to 64 letters, numbers, dashes, and underscores.",
  ownServer: "Only your own room server lets you pick the code.",
  full: "That room is full.",
  locked: "That room is locked.",
  removed: "You were removed from the room.",
  outdated: "This game was updated. Reload the page to play.",
  broken: "This match stopped because its server scripts have a problem.",
  idle: "You left the match because you didn't play for a while.",
  over: "That match ended.",
  off: "Matches aren't available right now. Try again later.",
  noMatches: "Matches work when you play a project from its link.",
  allFull: "Every match is full. Try again in a minute.",
  version: "This game needs a newer version of Sprocket.",
  code: "That isn't a room code.",
  server: "That isn't a room server's address. It starts with wss:// or ws://.",
  notAllowed: "This account can't join multiplayer rooms.",
  offline: "Couldn't connect. Check your internet connection.",
  lost: "Lost the connection to the room.",
};

export type RoomEvent =
  | { type: "joined" | "left" | "dropped" | "host"; player: number }
  | { type: "room"; key: string }
  | { type: "value"; key: string; player: number }
  | ({ type: "message"; from: number } & Said);

/** Messages waiting to go out; a loop that sends every frame loses the rest. */
const MAX_WAITING = 100;

type How = Extract<ClientMessage, { type: "join" }>["how"];

const empty = (values: Values) => Object.keys(values).length === 0;

/**
 * A game's place in a room. Reading is instant, from the copy kept here; changes show here at once
 * and reach everyone else a moment later. A dropped connection comes back on its own, with the same
 * player number.
 */
export class RoomClient {
  /** `in` and `reconnecting` both have a room. */
  status: "out" | "joining" | "in" | "reconnecting" = "out";
  code = "";
  /** This player's number; 0 without a room. */
  me = 0;
  host = 0;
  /** In a match, where the server decides and no player is the host. */
  inMatch = false;
  /** Strangers can find this room in the project's list (ADR 0091). */
  isPublic = false;
  /** Someone's own server for the rooms made or joined next; empty for Sprocket's. */
  server = "";
  /** The ID to join with next; empty lets the server make one up. */
  id = "";
  /** Seconds to keep trying after the connection drops. */
  retryFor = RETRY_FOR;
  /** The most players this room's server allows. */
  most = MAX_PLAYERS;
  /** Why joining failed or the room was lost; empty when nothing's wrong. */
  problem = "";

  private players = new Map<number, PlayerInfo>();
  private room: Values = {};
  private name = "";
  private session = "";
  private own: Values = {};
  private unsentOwn: Values = {};
  private unsentRoom: Values = {};
  private unsentGiven = new Map<number, Values>();
  private unsentSays: (Said & { to?: number })[] = [];
  private sent: RoomRules = {};
  /** The server and ID this room was joined with. */
  private joined: { server: string; id: string; place?: MatchPlace; share?: string } = {
    server: "",
    id: "",
  };
  /** Numbers read with `smooth`, with their last few values and when each came. */
  private trails = new Map<string, { at: number; value: number }[]>();
  /** Adding this to our clock gives the room's. */
  private offset = 0;
  private bestDelay = Infinity;

  private socket: Socket | undefined;
  private flushing: ReturnType<typeof setTimeout> | undefined;
  private pinging: ReturnType<typeof setInterval> | undefined;
  private retrying: ReturnType<typeof setTimeout> | undefined;
  private connecting: ReturnType<typeof setTimeout> | undefined;
  /** Runs out when nothing answers a ping. */
  private silence: ReturnType<typeof setTimeout> | undefined;
  private droppedAt = 0;
  private tries = 0;
  private away = false;
  private settle: (() => void) | undefined;
  private deciding: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly open: OpenSocket,
    private readonly happened: (event: RoomEvent) => void = () => {},
    private readonly secrets?: Secrets,
  ) {}

  get inRoom() {
    return this.status === "in" || this.status === "reconnecting";
  }

  /** Never while reconnecting: a host nobody hears would play the round out alone, and win it. */
  get isHost() {
    return this.status === "in" && this.host === this.me;
  }

  get count() {
    return this.players.size;
  }

  /** The numbers of everyone here, lowest first. */
  get numbers() {
    return [...this.players.keys()].sort((a, b) => a - b);
  }

  has(player: number) {
    return this.players.has(player);
  }

  /** False for a player who isn't here, or whose connection dropped. */
  isConnected(player: number) {
    const found = this.players.get(player);
    if (player === this.me) return this.status === "in";
    return !!found && !found.dropped;
  }

  idOf(player: number) {
    return this.players.get(player)?.id ?? "";
  }

  nameOf(player: number) {
    return this.players.get(player)?.name ?? "";
  }

  valueOf(player: number, key: string): Shared | undefined {
    const found = this.players.get(player);
    if (!found) return undefined;
    if (Object.hasOwn(found.given, key)) return found.given[key];
    return Object.hasOwn(found.own, key) ? found.own[key] : undefined;
  }

  /** Copies, to look at: what a player shares, what the host set on them, and the room's values. */
  sharedBy(player: number): Values {
    return { ...this.players.get(player)?.own };
  }

  givenTo(player: number): Values {
    return { ...this.players.get(player)?.given };
  }

  roomValues(): Values {
    return { ...this.room };
  }

  roomValue(key: string): Shared | undefined {
    return Object.hasOwn(this.room, key) ? this.room[key] : undefined;
  }

  /** Seconds since the room opened, the same for every player. */
  clock() {
    return this.inRoom ? Math.max(0, performance.now() / 1000 + this.offset) : 0;
  }

  /**
   * Makes a room with a new code. Settles when it's in, or `problem` says why not. With the ID of a
   * shared project, it asks for a public room, and `isPublic` says whether it is one.
   */
  async create(name: string, share?: string) {
    // A code in use is one in millions, so a second try is already rare.
    for (let i = 0; i < 3; i++) {
      await this.enter(makeCode(), name, "create", undefined, share);
      if (this.problem !== PROBLEMS.taken) return;
    }
  }

  /** Makes a room with a code of your choice, on someone's own server. */
  async createWith(typed: string, name: string) {
    const code = cleanOwnCode(typed);
    if (this.server && code) return this.enter(code, name, "create");
    this.leave();
    this.problem = this.server ? PROBLEMS.ownCode : PROBLEMS.ownServer;
  }

  async join(typed: string, name: string) {
    const code = this.server ? cleanOwnCode(typed) : cleanCode(typed);
    if (code) return this.enter(code, name, "join");
    this.leave();
    this.problem = this.server ? PROBLEMS.ownCode : PROBLEMS.code;
  }

  /** Hops into a match with space, or starts one. */
  async joinMatch(name: string, place: MatchPlace | undefined) {
    if (!place) {
      this.leave();
      this.problem = PROBLEMS.noMatches;
      return;
    }
    // From the first, so players fill matches that are going before a new one starts.
    for (let number = 1; number <= MAX_MATCHES; number++) {
      await this.enter(String(number), name, "join", place);
      const next = [PROBLEMS.full, PROBLEMS.locked, PROBLEMS.over].includes(this.problem);
      if (!next) return;
      if ("open" in place) return;
    }
    this.problem = PROBLEMS.allFull;
  }

  /**
   * A player's number as it was a moment ago, moving evenly between the values that came, so
   * something drawn with it glides instead of jumping.
   */
  smooth(player: number, key: string): Shared | undefined {
    const now = this.valueOf(player, key);
    if (typeof now !== "number" || player === this.me) return now;
    const id = `${player}:${key}`;
    const trail = this.trails.get(id);
    if (!trail) {
      this.trails.set(id, [{ at: performance.now(), value: now }]);
      return now;
    }
    const at = performance.now() - SMOOTH_DELAY;
    const next = trail.findIndex((p) => p.at > at);
    if (next < 0) return trail.at(-1)!.value;
    if (next === 0) return trail[0]!.value;
    const [a, b] = [trail[next - 1]!, trail[next]!];
    return a.value + ((b.value - a.value) * (at - a.at)) / (b.at - a.at);
  }

  private trace(player: number, key: string) {
    const trail = this.trails.get(`${player}:${key}`);
    const value = this.valueOf(player, key);
    if (!trail || typeof value !== "number") return;
    const at = performance.now();
    const last = trail.at(-1)!;
    // Still for a while: it starts moving now, not back when it stopped.
    if (at - last.at > SMOOTH_DELAY) trail.push({ at: at - SEND_EVERY, value: last.value });
    trail.push({ at, value });
    while (trail.length > 2 && trail[1]!.at < at - SMOOTH_DELAY * 2) trail.shift();
  }

  leave() {
    if (this.socket && this.me) this.send({ type: "leave" });
    this.reset();
    this.problem = "";
  }

  /** The page is closing. With an ID, the player can come back to their place. */
  close() {
    if (this.joined.id) this.reset();
    else this.leave();
  }

  share(key: string, value: Shared) {
    if (!this.inRoom || !isKey(key) || !isShared(value) || this.own[key] === value) return;
    this.own[key] = value;
    this.later({ type: "value", key, player: this.me });
    this.unsentOwn[key] = value;
    this.soon();
  }

  /** The host only: sets a value on a player. Anyone else's is ignored. */
  give(player: number, key: string, value: Shared) {
    const found = this.players.get(player);
    if (!this.isHost || !found || !isKey(key) || !isShared(value) || found.given[key] === value)
      return;
    found.given[key] = value;
    this.later({ type: "value", key, player });
    const unsent = this.unsentGiven.get(player) ?? {};
    unsent[key] = value;
    this.unsentGiven.set(player, unsent);
    this.soon();
  }

  /** The host only: sets a value the whole room sees. Anyone else's is ignored. */
  setRoom(key: string, value: Shared) {
    if (!this.isHost || !isKey(key) || !isShared(value) || this.room[key] === value) return;
    this.room[key] = value;
    this.later({ type: "room", key });
    this.unsentRoom[key] = value;
    this.soon();
  }

  /** The host only: locks the room, sets its size, removes a player, or makes another the host. */
  manage(change: Omit<Extract<ClientMessage, { type: "manage" }>, "type">) {
    if (!this.isHost || this.status !== "in") return;
    const { sent } = this;
    const { remove, host, ...rules } = change;
    // A script may lock the room every frame; only a change is sent.
    const same = (Object.keys(rules) as (keyof RoomRules)[]).every((k) => rules[k] === sent[k]);
    if (same && !remove && !host) return;
    this.sent = { ...sent, ...rules };
    this.send({ type: "manage", ...change });
  }

  /** Sends a message to everyone else, or to one player. It's lost if the connection is down. */
  say(name: string, value: Shared, to?: number) {
    if (this.status !== "in" || !isKey(name) || !isShared(value)) return;
    if (to !== undefined && (to === this.me || !this.players.has(to))) return;
    if (this.unsentSays.length >= MAX_WAITING) return;
    this.unsentSays.push({ name, value, ...(to !== undefined && { to }) });
    this.soon();
  }

  /** The game's tab is hidden, where browsers pause games, so someone else should be the host. */
  setAway(away: boolean) {
    if (this.away === away) return;
    this.away = away;
    if (this.status === "in") this.send({ type: "away", away });
  }

  private enter(code: string, name: string, how: How, place?: MatchPlace, share?: string) {
    this.leave();
    if (!place && this.server && !/^wss?:\/\//.test(this.server)) {
      this.problem = PROBLEMS.server;
      return Promise.resolve();
    }
    this.status = "joining";
    this.code = code;
    this.name = cleanName(name);
    this.joined = {
      server: place ? "" : this.server,
      id: cleanId(this.id),
      ...(place && { place }),
      ...(share && !this.server && { share }),
    };
    this.session = this.sessionOf(this.joined);
    const settled = new Promise<void>((resolve) => (this.settle = resolve));
    this.connect(how);
    return settled;
  }

  private sessionOf({ server, id, place }: RoomClient["joined"]) {
    if (!id || !this.secrets) return newSession();
    const key = JSON.stringify([place && "share" in place ? place.share : server, id]);
    const kept = this.secrets.get(key);
    if (kept) return kept;
    const session = newSession();
    this.secrets.set(key, session);
    return session;
  }

  private connect(how: How) {
    let socket: Socket;
    try {
      const { place, server } = this.joined;
      if (place && "open" in place) socket = place.open();
      else socket = this.open(this.code, server, place?.share);
    } catch (error) {
      if (error instanceof DOMException && error.name === "NotAllowedError")
        return this.fail("notAllowed");
      return this.dropped();
    }
    this.socket = socket;
    this.connecting = setTimeout(() => this.drop(socket), CONNECT_WITHIN);
    // An older socket's events are ignored once another has taken its place.
    socket.onopen = () => {
      if (this.socket !== socket) return;
      this.send({
        type: "join",
        protocol: PROTOCOL,
        name: this.name,
        session: this.session,
        ...(this.joined.id && { id: this.joined.id }),
        how,
        ...(how === "create" && this.joined.share && { share: this.joined.share }),
        own: this.own,
        away: this.away,
        ...(this.joined.place &&
          "version" in this.joined.place && { version: this.joined.place.version }),
      });
    };
    socket.onmessage = ({ data }) => {
      if (this.socket !== socket || typeof data !== "string") return;
      this.heard();
      let message: ServerMessage;
      try {
        message = JSON.parse(data) as ServerMessage;
      } catch {
        return;
      }
      this.receive(message);
    };
    socket.onclose = () => this.drop(socket);
  }

  private drop(socket: Socket) {
    if (this.socket !== socket) return;
    this.socket = undefined;
    socket.close();
    this.dropped();
  }

  private dropped() {
    clearTimeout(this.connecting);
    clearInterval(this.pinging);
    this.heard();
    if (this.status === "joining") return this.fail("offline");
    if (this.status === "in") {
      this.status = "reconnecting";
      this.droppedAt = performance.now();
      this.tries = 0;
    }
    if (performance.now() - this.droppedAt > this.retryFor * 1000 || this.retryFor <= 0)
      return this.fail("lost");
    // Spread out, so a room that all dropped together doesn't come back in one burst.
    const wait = RETRY_AFTER[Math.min(this.tries++, RETRY_AFTER.length - 1)]!;
    this.retrying = setTimeout(() => this.connect("resume"), wait * (0.75 + Math.random() / 2));
  }

  private fail(why: keyof typeof PROBLEMS) {
    this.reset();
    this.problem = PROBLEMS[why];
  }

  private reset() {
    const { socket } = this;
    this.socket = undefined;
    socket?.close();
    clearTimeout(this.flushing);
    clearTimeout(this.retrying);
    clearTimeout(this.connecting);
    clearTimeout(this.deciding);
    clearInterval(this.pinging);
    this.flushing = undefined;
    this.heard();
    this.status = "out";
    this.code = "";
    this.most = MAX_PLAYERS;
    this.me = 0;
    this.host = 0;
    this.inMatch = false;
    this.isPublic = false;
    this.trails.clear();
    this.players.clear();
    this.room = {};
    this.own = {};
    this.unsentOwn = {};
    this.unsentRoom = {};
    this.unsentGiven.clear();
    this.unsentSays = [];
    this.sent = {};
    this.bestDelay = Infinity;
    this.settled();
  }

  private settled() {
    clearTimeout(this.deciding);
    const { settle } = this;
    this.settle = undefined;
    settle?.();
  }

  private receive(message: ServerMessage) {
    switch (message.type) {
      case "welcome":
        return this.welcomed(message);
      case "public":
        this.isPublic = message.public;
        this.settled();
        return;
      case "refused":
        return this.fail(message.reason);
      case "joined":
        this.players.set(message.player.number, message.player);
        this.happened({ type: "joined", player: message.player.number });
        return;
      case "sync":
        for (const [number, set] of Object.entries(message.players ?? {}))
          this.receive({ type: "give", player: Number(number), set });
        if (message.room) this.changeRoom({ ...this.room, ...message.room });
        return;
      case "left":
        this.players.delete(message.player);
        this.unsentGiven.delete(message.player);
        this.happened({ type: "left", player: message.player });
        return;
      case "dropped": {
        const player = this.players.get(message.player);
        if (!player) return;
        player.dropped = true;
        this.happened({ type: "dropped", player: message.player });
        return;
      }
      case "host":
        this.changeHost(message.host);
        return;
      case "share":
      case "give": {
        const player = this.players.get(message.player);
        if (!player) return;
        const keys = Object.keys(message.set);
        const before = keys.map((key) => this.valueOf(message.player, key));
        Object.assign(message.type === "give" ? player.given : player.own, message.set);
        keys.forEach((key, i) => {
          this.trace(message.player, key);
          if (this.valueOf(message.player, key) !== before[i])
            this.happened({ type: "value", key, player: message.player });
        });
        return;
      }
      case "room":
        this.changeRoom({ ...this.room, ...message.set });
        return;
      case "said":
        for (const said of message.messages)
          this.happened({ type: "message", from: message.from, ...said });
        return;
      case "pong": {
        // The quickest answer gives the closest reading of the room's clock.
        const delay = performance.now() - message.at;
        if (delay > this.bestDelay * 1.5) return;
        this.bestDelay = Math.min(delay, this.bestDelay);
        this.offset = message.clock + delay / 2000 - performance.now() / 1000;
        return;
      }
    }
  }

  private welcomed(message: Extract<ServerMessage, { type: "welcome" }>) {
    clearTimeout(this.connecting);
    this.status = "in";
    this.sent = {};
    this.me = message.you;
    this.inMatch = !!message.server;
    this.isPublic = !!message.public;
    this.trails.clear();
    this.players = new Map(message.players.map((p) => [p.number, p]));
    const mine = this.players.get(this.me);
    this.most = message.most ?? MAX_PLAYERS;
    if (mine) {
      // Back after closing the page: the server still has what we shared before.
      this.own = { ...mine.own, ...this.own };
      // The same object, so what we share shows on our own player at once.
      mine.own = this.own;
    }
    const { host, unsentRoom } = this;
    this.host = message.host;
    if (host !== message.host) this.later({ type: "host", player: message.host });
    this.changeRoom(this.isHost ? { ...message.room, ...unsentRoom } : message.room);
    this.offset = message.clock - performance.now() / 1000;
    this.bestDelay = Infinity;
    if (this.isHost) {
      // What we changed while the connection was down still counts.
      for (const [number, set] of this.unsentGiven) {
        const player = this.players.get(number);
        if (player) Object.assign(player.given, set);
      }
    } else {
      this.unsentRoom = {};
      this.unsentGiven.clear();
    }
    this.soon();
    this.ping();
    clearInterval(this.pinging);
    this.pinging = setInterval(() => this.ping(), PING_EVERY);
    if (this.settle && this.joined.share)
      this.deciding = setTimeout(() => this.settled(), PUBLIC_WITHIN);
    else this.settled();
  }

  /** Our own changes are told after the script that made them pauses. */
  private later(event: RoomEvent) {
    queueMicrotask(() => {
      if (this.inRoom) this.happened(event);
    });
  }

  private changeHost(host: number) {
    if (this.host === host) return;
    this.host = host;
    this.sent = {};
    this.happened({ type: "host", player: host });
  }

  private changeRoom(next: Values) {
    const before = this.room;
    this.room = next;
    for (const key of Object.keys(next))
      if (!Object.hasOwn(before, key) || before[key] !== next[key])
        this.later({ type: "room", key });
  }

  /** The device lost its network. A server on the same computer still answers, so ask it. */
  networkLost() {
    if (this.status !== "in") return;
    this.heard();
    this.ping(NO_ANSWER_OFFLINE);
  }

  private ping(within = NO_ANSWER) {
    const { socket } = this;
    if (!socket) return;
    this.silence ??= setTimeout(() => this.drop(socket), within);
    this.send({ type: "ping", at: performance.now() });
  }

  private heard() {
    clearTimeout(this.silence);
    this.silence = undefined;
  }

  private soon() {
    this.flushing ??= setTimeout(() => this.flush(), SEND_EVERY);
  }

  private flush() {
    this.flushing = undefined;
    if (this.status !== "in") return;
    if (!empty(this.unsentOwn)) this.send({ type: "share", set: this.unsentOwn });
    if (!empty(this.unsentRoom)) this.send({ type: "room", set: this.unsentRoom });
    for (const [player, set] of this.unsentGiven) this.send({ type: "give", player, set });
    this.unsentOwn = {};
    this.unsentRoom = {};
    this.unsentGiven.clear();
    // After the values, so a message can be about one that just changed.
    if (this.unsentSays.length)
      this.send({ type: "say", messages: this.unsentSays.splice(0, MAX_SAYS) });
    if (this.unsentSays.length) this.soon();
  }

  private send(message: ClientMessage) {
    try {
      this.socket?.send(JSON.stringify(message));
    } catch {
      // Closing: its close event starts a reconnect, which sends everything again.
    }
  }
}
