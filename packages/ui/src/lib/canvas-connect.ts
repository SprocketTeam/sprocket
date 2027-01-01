import { createConnect, type ConnectDraft } from "@ui-sdk/core";
import { createHost } from "./canvas-host.ts";

export interface ConnectorOptions {
  /** The places a line can start or end, by key. */
  ports: () => { key: string; el: HTMLElement }[];
  canConnect?: (from: string, to: string) => boolean;
  /** Your units for a point on screen, like a view's `toCanvas`. */
  toCanvas?: (clientX: number, clientY: number) => { x: number; y: number };
  /** What screen readers call a port. */
  label: (key: string) => string;
  /** Joins two ports. Returns whether it did. */
  onConnect: (from: string, to: string) => boolean;
}

/**
 * Lines drawn between things, with the pointer or the keyboard. The line being drawn is outside
 * React state: read it with `subscribe` and `get`, and only what draws it renders.
 */
export function createConnector(options: () => ConnectorOptions) {
  const host = createHost<{ line: ConnectDraft | null }>({ line: null }, undefined, () =>
    options()
      .ports()
      .map((port) => ({ slot: "port", ...port })),
  );
  const connect = createConnect(host.context, {
    slot: "port",
    draft: "line",
    canConnect: (from, to) => options().canConnect?.(from, to) ?? true,
    point: (x, y) => options().toCanvas?.(x, y) ?? { x, y },
    label: (key) => options().label(key),
    connect: (from, to) => options().onConnect(from, to),
  });
  return {
    ...connect,
    /** What a port is to the line: where it starts, where it would land, or one that can take it. */
    role: (key: string) => connect.role(host.get(), key),
    get: () => host.get().line,
    subscribe: host.subscribe,
    release: host.release,
  };
}

export type Connector = ReturnType<typeof createConnector>;
