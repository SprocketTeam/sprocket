import type { Value } from "@sprocket/lang";
import { Monitor } from "./monitor.ts";
import { WEB_OFF, webOff } from "./webOff.ts";

const ANSWER_WITHIN = 15_000;
const CONNECT_WITHIN = 8000;
const MAX_ANSWER = 1_000_000;
const MAX_SEND = 100_000;
const MAX_UNSENT = 1_000_000;

export const OFFLINE = "Go Offline is on in Devtools.";

export type WebEvent = "message" | "closed";

export function addressOf(typed: string, protocols: string[]): URL | undefined {
  try {
    const url = new URL(typed.trim());
    return protocols.includes(url.protocol) ? url : undefined;
  } catch {
    return undefined;
  }
}

// A WebSocket sends the site's cookies, so a shared project could use one as the signed-in player.
export const isSprocket = (url: URL) => /(^|\.)sprocket\.ethen\.net$/.test(url.hostname);

const isJson = (text: string) => {
  try {
    return typeof JSON.parse(text) === "object";
  } catch {
    return false;
  }
};

/** The answer's text, or undefined when it's too long. */
async function readText(response: Response): Promise<string | undefined> {
  const reader = response.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder();
  let text = "";
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > MAX_ANSWER) {
      await reader.cancel();
      return undefined;
    }
    text += decoder.decode(value, { stream: true });
  }
}

/** Web requests and one open connection for a running project. Problems are kept, never thrown. */
export class WebClient {
  /** The last request's answer code, or 0 when nothing answered. */
  status = 0;
  problem = "";
  message = "";
  connectionProblem = "";

  private socket: WebSocket | undefined;
  private connecting: (() => void) | undefined;
  private requests = new Set<AbortController>();
  private release = () => {};

  constructor(
    private readonly happened: (event: WebEvent) => void = () => {},
    private readonly monitor = new Monitor(),
  ) {}

  /** The address of the open or opening connection. */
  address = "";

  get connected() {
    return this.socket?.readyState === WebSocket.OPEN;
  }

  /** With `cancel`, a request nobody waits for anymore stops, and leaves no problem behind. */
  async request(typed: string, body?: string, cancel?: AbortSignal): Promise<string> {
    const failed = (problem: string, status = 0) => {
      this.status = status;
      this.problem = problem;
      return "";
    };
    const url = addressOf(typed, ["https:", "http:"]);
    if (webOff()) return failed(WEB_OFF);
    if (!url) return failed("That isn't a web address. It starts with https://.");
    if (body !== undefined && body.length > MAX_SEND) return failed("That's too much to send.");
    const stop = new AbortController();
    const method = body === undefined ? "GET" : "POST";
    const started = performance.now();
    let size = 0;
    const done = (text: string) => {
      const { status, problem } = this;
      this.monitor.requested(method, url, started, { status, problem, size });
      return text;
    };
    const cancelled = () => {
      this.monitor.requested(method, url, started, { status: 0, problem: "Cancelled.", size: 0 });
      return "";
    };
    const giveUp = () => stop.abort();
    cancel?.addEventListener("abort", giveUp);
    this.requests.add(stop);
    if (body !== undefined) this.monitor.sent += body.length;
    const timer = setTimeout(() => stop.abort(), ANSWER_WITHIN);
    try {
      if (this.monitor.offline) throw new Error("Devtools is offline");
      const response = await fetch(url, {
        // Never as the person who's signed in.
        credentials: "omit",
        referrerPolicy: "no-referrer",
        signal: stop.signal,
        ...(body !== undefined && {
          method: "POST",
          body,
          headers: { "Content-Type": isJson(body) ? "application/json" : "text/plain" },
        }),
      });
      const text = await readText(response);
      if (cancel?.aborted) return cancelled();
      if (text === undefined) return done(failed("The answer is too long.", response.status));
      size = text.length;
      this.status = response.status;
      this.problem = response.ok ? "" : `The site answered with an error (${response.status}).`;
      return done(text);
    } catch {
      if (cancel?.aborted) return cancelled();
      return done(
        failed(
          this.monitor.offline
            ? OFFLINE
            : stop.signal.aborted
              ? "The site took too long to answer."
              : "Couldn't reach the site, or it doesn't allow requests from other sites.",
        ),
      );
    } finally {
      clearTimeout(timer);
      cancel?.removeEventListener("abort", giveUp);
      this.requests.delete(stop);
    }
  }

  connect(typed: string): Promise<void> {
    this.disconnect();
    const url = addressOf(typed, ["wss:", "ws:"]);
    if (!url || isSprocket(url)) {
      this.connectionProblem = url
        ? "Projects can't connect to Sprocket's own servers."
        : "That isn't a connection address. It starts with wss://.";
      return Promise.resolve();
    }
    if (webOff()) {
      this.connectionProblem = WEB_OFF;
      return Promise.resolve();
    }
    if (this.monitor.offline) {
      this.connectionProblem = OFFLINE;
      return Promise.resolve();
    }
    let socket: WebSocket;
    try {
      socket = new WebSocket(url);
    } catch {
      this.connectionProblem = "Couldn't connect.";
      return Promise.resolve();
    }
    this.socket = socket;
    this.address = url.href;
    return new Promise((resolve) => {
      const timer = setTimeout(() => ended(), CONNECT_WITHIN);
      const settle = () => {
        clearTimeout(timer);
        this.connecting = undefined;
        resolve();
      };
      // An older connection's events are ignored once another has taken its place.
      const ended = () => {
        if (this.socket !== socket) return;
        const opened = !this.connecting;
        this.socket = undefined;
        this.closed();
        socket.close();
        this.connectionProblem = opened ? "The connection closed." : "Couldn't connect.";
        this.connecting?.();
        this.monitor.note("connection", {
          text: opened ? "Closed" : "Couldn't connect",
          problem: true,
        });
        if (opened) this.happened("closed");
      };
      this.connecting = settle;
      this.release = this.monitor.whenOffline(ended);
      socket.onopen = () => {
        if (this.socket !== socket) return;
        this.monitor.note("connection", { text: `Connected to ${url.host}` });
        settle();
      };
      socket.onclose = ended;
      socket.onmessage = ({ data }) => {
        if (this.socket !== socket || typeof data !== "string" || data.length > MAX_ANSWER) return;
        this.message = data;
        this.monitor.received += data.length;
        this.monitor.note("connection", { text: "Message", detail: data.slice(0, 300) }, "in");
        this.happened("message");
      };
    });
  }

  send(text: string) {
    const { socket } = this;
    if (!socket || !this.connected || text.length > MAX_SEND) return;
    // A loop that sends faster than the network can would fill the memory.
    if (socket.bufferedAmount >= MAX_UNSENT) return;
    socket.send(text);
    this.monitor.sent += text.length;
    this.monitor.note("connection", { text: "Message", detail: text.slice(0, 300) }, "out");
  }

  private closed() {
    this.address = "";
    this.release();
    this.release = () => {};
  }

  disconnect() {
    const { socket } = this;
    this.socket = undefined;
    this.closed();
    socket?.close();
    this.message = "";
    this.connectionProblem = "";
    this.connecting?.();
  }

  stop() {
    this.disconnect();
    for (const request of this.requests) request.abort();
    this.status = 0;
    this.problem = "";
  }
}

/** The value at a path like `player.items.0.name`, or `otherwise` without one of the same type. */
export function jsonValue(text: string, path: string, otherwise: Value): Value {
  let at: unknown;
  try {
    at = JSON.parse(text);
  } catch {
    return otherwise;
  }
  for (const key of path.split(".").filter(Boolean)) {
    if (typeof at !== "object" || at === null || !Object.hasOwn(at, key)) return otherwise;
    at = (at as Record<string, unknown>)[key];
  }
  // A whole object or list comes back as JSON, to look inside it again.
  if (typeof at === "object" && at !== null && typeof otherwise === "string")
    return JSON.stringify(at);
  return typeof at === typeof otherwise ? (at as Value) : otherwise;
}
