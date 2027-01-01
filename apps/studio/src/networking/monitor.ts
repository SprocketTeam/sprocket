import type { OpenSocket, ServerMessage, Socket, ClientMessage } from "@sprocket/multiplayer";

// What Networking's Devtools panels show, and the bad connections they can make (ADR 0062).

export type Way = "in" | "out";
export type Source = "room" | "web" | "connection";

export interface Traffic {
  id: number;
  /** When it first and last happened, in milliseconds. */
  since: number;
  at: number;
  way?: Way;
  source: Source;
  text: string;
  detail?: string;
  problem?: boolean;
  /** How many like it came close together. */
  count: number;
}

export interface Site {
  requests: number;
  /** How long the last one took, in milliseconds. */
  took: number;
  problem: boolean;
  at: number;
}

/** Stands in for a shared project when the match is in this page. */
export const THIS_PAGE = "this page";

const KEEP = 200;
const KEEP_SITES = 20;
// Players share where they are many times a second; those count up on one line.
const LOOK_BACK = 12;
const TOGETHER = 5000;
const DETAIL = 300;

const names = (set: object) => Object.keys(set).join(", ");
const short = (value: unknown) => {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return text.length > DETAIL ? `${text.slice(0, DETAIL)}…` : text;
};

type Line = Pick<Traffic, "text" | "detail" | "problem">;

/** A room message in words, or nothing for the ones that only measure the delay. */
export function describe(
  message: ClientMessage | ServerMessage,
  way: Way,
  match = false,
): Line | undefined {
  // A match has no host: its scripts on the server set everything.
  const setter = match ? "Server" : "Host";
  switch (message.type) {
    case "join":
      // Its `session` is a secret, so the message itself is never shown.
      return {
        text: match
          ? message.how === "resume"
            ? "Rejoin match"
            : "Join match"
          : message.share
            ? "Create public room"
            : { create: "Create room", join: "Join room", resume: "Rejoin room" }[message.how],
      };
    case "leave":
      return { text: match ? "Leave match" : "Leave room" };
    case "share":
      return {
        text:
          "player" in message
            ? `Player ${message.player} shared ${names(message.set)}`
            : `Share ${names(message.set)}`,
        detail: short(message.set),
      };
    case "give":
      return {
        text: `${way === "out" ? "Set" : `${setter} set`} player ${message.player}'s ${names(message.set)}`,
        detail: short(message.set),
      };
    case "room":
      return {
        text: `${way === "out" ? "Set" : `${setter} set`} the room's ${names(message.set)}`,
        detail: short(message.set),
      };
    case "sync": {
      const players = Object.values(message.players ?? {});
      const keys = [...new Set(players.flatMap((set) => Object.keys(set)))].sort();
      return {
        text: `Server set ${[
          ...(message.room ? [`the room's ${names(message.room)}`] : []),
          ...(keys.length ? [`players' ${keys.join(", ")}`] : []),
        ].join(" and ")}`,
        detail: short({ ...message.room, ...message.players }),
      };
    }
    case "say":
    case "said": {
      const list = [...new Set(message.messages.map((m) => m.name))].join(", ");
      return {
        text:
          message.type === "say"
            ? `Send message ${list}`
            : `${message.from ? `Player ${message.from}` : "Server"} sent message ${list}`,
        detail: short(message.messages.map((m) => m.value)),
      };
    }
    case "manage": {
      const { type: _, ...rules } = message;
      return { text: "Change the room", detail: short(rules) };
    }
    case "away":
      return { text: message.away ? "Tab hidden" : "Tab showing" };
    case "welcome":
      return { text: `Joined as player ${message.you}` };
    case "public":
      return { text: message.public ? "This room is public" : "This room is private" };
    case "refused":
      return { text: "Refused", detail: message.reason, problem: true };
    case "joined":
      return { text: `Player ${message.player.number} joined`, detail: message.player.name };
    case "left":
      return { text: `Player ${message.player} left` };
    case "dropped":
      return { text: `Player ${message.player} dropped`, problem: true };
    case "host":
      return { text: `Player ${message.host} is the host` };
    case "ping":
    case "pong":
      return undefined;
  }
}

export class Monitor {
  /** Off in exported pages, which have no Devtools, so nothing is kept there. */
  on = false;
  traffic: Traffic[] = [];
  sites = new Map<string, Site>();
  sent = 0;
  received = 0;
  /** The room connection's round trip, in milliseconds. */
  delay: number | undefined;
  /** When each player last sent something. */
  heard = new Map<number, number>();
  /** Extra round trip time to add, in milliseconds. */
  lag = 0;
  offline = false;
  changed: () => void = () => {};

  private next = 1;
  private ends = new Set<() => void>();

  note(source: Source, line: Line, way?: Way) {
    if (!this.on) return;
    const at = Date.now();
    const same = this.traffic
      .slice(-LOOK_BACK)
      .find(
        (t) => t.source === source && t.way === way && t.text === line.text && at - t.at < TOGETHER,
      );
    if (same) Object.assign(same, line, { at, count: same.count + 1 });
    else {
      this.traffic.push({
        ...line,
        id: this.next++,
        since: at,
        at,
        source,
        count: 1,
        ...(way && { way }),
      });
      if (this.traffic.length > KEEP) this.traffic.splice(0, this.traffic.length - KEEP);
    }
    this.changed();
  }

  /** A finished web request. */
  requested(
    method: string,
    url: URL,
    started: number,
    result: { status: number; problem: string; size: number },
  ) {
    if (!this.on) return;
    const took = Math.round(performance.now() - started);
    const problem = !!result.problem;
    const before = this.sites.get(url.host);
    this.sites.delete(url.host);
    this.sites.set(url.host, {
      requests: (before?.requests ?? 0) + 1,
      took,
      problem,
      at: Date.now(),
    });
    if (this.sites.size > KEEP_SITES) this.sites.delete(this.sites.keys().next().value!);
    this.received += result.size;
    this.note("web", {
      text: `${method} ${url.host}${url.pathname}`,
      detail: result.problem || `${result.status}, ${took} ms`,
      problem,
    });
  }

  clear() {
    this.traffic = [];
    this.sites.clear();
    this.sent = 0;
    this.received = 0;
    this.changed();
  }

  /** Nobody's watching: keeps nothing more, and gives back a normal connection. */
  stop() {
    this.changed = () => {};
    this.on = false;
    this.lag = 0;
    this.offline = false;
    this.clear();
  }

  setOffline(offline: boolean) {
    this.offline = offline;
    if (offline) for (const end of this.ends) end();
    this.changed();
  }

  /** Runs `end` when Devtools takes the connection away. Call what comes back once it's closed. */
  whenOffline(end: () => void) {
    this.ends.add(end);
    return () => void this.ends.delete(end);
  }

  /** The same sockets, with what goes through them noted, and slowed down when there's lag. */
  watch(open: OpenSocket): OpenSocket {
    return (code, server, match) => {
      if (!this.on) return open(code, server, match);
      if (this.offline) throw new Error("Devtools is offline");
      const inner = open(code, server, match);
      const outgoing = this.queue();
      const incoming = this.queue();
      const outer: Socket = {
        onopen: null,
        onmessage: null,
        onclose: null,
        send: (text) => {
          this.saw(text, "out", !!match);
          outgoing(() => inner.send(text));
        },
        close: () => {
          forget();
          outgoing(() => inner.close());
        },
      };
      const forget = this.whenOffline(() => {
        forget();
        inner.close();
        outer.onclose?.();
      });
      inner.onopen = () => incoming(() => outer.onopen?.());
      inner.onmessage = (event) => {
        incoming(() => {
          if (typeof event.data === "string") this.saw(event.data, "in", !!match);
          outer.onmessage?.(event);
        });
      };
      inner.onclose = () => {
        forget();
        incoming(() => outer.onclose?.());
      };
      return outer;
    };
  }

  private saw(text: string, way: Way, match: boolean) {
    if (way === "out") this.sent += text.length;
    else this.received += text.length;
    let message: ClientMessage | ServerMessage;
    try {
      message = JSON.parse(text) as ClientMessage | ServerMessage;
    } catch {
      return;
    }
    if (message.type === "pong")
      this.delay = Math.max(0, Math.round(performance.now() - message.at));
    if (way === "in") {
      const from = "from" in message ? message.from : "player" in message ? message.player : 0;
      if (typeof from === "number" && from && message.type !== "give")
        this.heard.set(from, Date.now());
    }
    if (message.type === "sync")
      for (const n of Object.keys(message.players ?? {})) this.heard.set(Number(n), Date.now());
    const line = describe(message, way, match);
    if (line) this.note("room", line, way);
    else this.changed();
  }

  /** Half the lag each way, always in order, also while the lag changes. */
  private queue() {
    const waiting: (() => void)[] = [];
    let last = 0;
    return (action: () => void) => {
      if (!this.lag && !waiting.length) return action();
      waiting.push(action);
      const now = performance.now();
      last = Math.max(last, now + this.lag / 2);
      setTimeout(() => {
        try {
          waiting.shift()?.();
        } catch {
          // The socket closed while this waited; its close event says so.
        }
      }, last - now);
    };
  }
}
