import { RoomClient, type Socket } from "../src/client.ts";
import type { ClientMessage, ServerMessage } from "../src/protocol.ts";
import {
  connected,
  disconnected,
  received,
  type Limits,
  type Connection,
  type ConnectionState,
  type RoomHost,
  type RoomRecord,
} from "../src/room.ts";

interface Line {
  connection: Connection;
  close(): void;
  /** Nothing gets through either way, and neither side is told. */
  cut: boolean;
}

/** The rooms server's rules with sockets made of function calls. Everything goes through JSON. */
export function fakeRooms(limits?: Limits, more: (code: string) => Partial<RoomHost> = () => ({})) {
  const rooms = new Map<string, { record?: string; lines: Set<Line> }>();
  const roomOf = (code: string) => {
    let room = rooms.get(code);
    if (!room) rooms.set(code, (room = { lines: new Set() }));
    return room;
  };
  const hostOf = (code: string): RoomHost => ({
    connections: () => [...roomOf(code).lines].map((l) => l.connection),
    load: () => {
      const { record } = roomOf(code);
      return record ? (JSON.parse(record) as RoomRecord) : undefined;
    },
    save: (record) => void (roomOf(code).record = JSON.stringify(record)),
    now: () => Date.now(),
    limits,
    ...more(code),
  });
  const down = { now: false };

  const open = (code: string): Socket => {
    const room = roomOf(code);
    const host = hostOf(code);
    let state: string | undefined;
    let closed = false;
    const end = () => {
      if (closed) return;
      closed = true;
      room.lines.delete(line);
      if (!line.cut) queueMicrotask(() => socket.onclose?.());
      void disconnected(host, line.connection);
    };
    const line: Line = {
      cut: false,
      close: end,
      connection: {
        id: crypto.randomUUID(),
        get state() {
          return state ? (JSON.parse(state) as ConnectionState) : undefined;
        },
        setState: (next) => void (state = JSON.stringify(next)),
        send: async (message: ServerMessage) => {
          if (closed) throw new Error("Can't send on a closed socket");
          const data = JSON.stringify(message);
          if (!line.cut) queueMicrotask(() => socket.onmessage?.({ data }));
        },
        close: end,
      },
    };
    const socket: Socket = {
      onopen: null,
      onmessage: null,
      onclose: null,
      send: (text) => {
        if (!closed && !line.cut)
          void received(host, line.connection, JSON.parse(text) as ClientMessage);
      },
      close: end,
    };
    queueMicrotask(() => {
      if (down.now) {
        closed = true;
        return socket.onclose?.();
      }
      room.lines.add(line);
      connected(host, line.connection, "203.0.113.7");
      socket.onopen?.();
    });
    return socket;
  };

  return {
    open,
    client: () => new RoomClient(open),
    /** Every connection in the room ends, as in a deploy. */
    dropAll: (code: string) => {
      for (const line of roomOf(code).lines) line.close();
    },
    /** The connections stay open but nothing arrives, as when Wi-Fi goes. */
    cutNewest: (code: string) => {
      const line = [...roomOf(code).lines].at(-1);
      if (line) line.cut = true;
    },
    cutOldest: (code: string) => {
      const [line] = roomOf(code).lines;
      if (line) line.cut = true;
    },
    down,
    roomOf,
    hostOf,
  };
}
