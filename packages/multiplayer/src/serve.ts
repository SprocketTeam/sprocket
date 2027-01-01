import { createServer } from "node:http";
import { WebSocketServer, type WebSocket } from "ws";
import { clientMessage } from "./messages.ts";
import { cleanOwnCode, type ServerMessage } from "./protocol.ts";
import {
  connected,
  disconnected,
  isOver,
  received,
  type Connection,
  type ConnectionState,
  type Limits,
  type RoomHost,
  type RoomRecord,
} from "./room.ts";

// The rooms server for a computer of your own, with the same rules as Sprocket's. Rooms live in
// memory, so they end when it stops.

export interface ServeOptions extends Limits {
  port: number;
  /** Sites whose games may connect, like `https://example.com`. Empty lets every site. */
  origins: string[];
}

export const DEFAULTS: ServeOptions = {
  port: 3003,
  players: 100,
  keepPlace: 24 * 60 * 60,
  keepRoom: 7 * 24 * 60 * 60,
  origins: [],
};

const MAX_MESSAGE = 64_000;
const MAX_SOCKETS = 10_000;
const MAX_ROOMS = 10_000;
/** A connection reading this far behind is closed; it can come back. */
const MAX_BEHIND = 4_000_000;
const TIDY_EVERY = 30_000;

interface Room {
  record?: RoomRecord;
  connections: Map<string, Connection>;
}

// One message goes to a whole room, so it's turned into text once.
const texts = new WeakMap<ServerMessage, string>();
function textOf(message: ServerMessage): string {
  let text = texts.get(message);
  if (text === undefined) texts.set(message, (text = JSON.stringify(message)));
  return text;
}

function connectionOf(socket: WebSocket): Connection {
  let state: ConnectionState | undefined;
  return {
    id: crypto.randomUUID(),
    get state() {
      return state;
    },
    setState: (next) => void (state = next),
    send: async (message) => {
      if (socket.bufferedAmount > MAX_BEHIND) return socket.terminate();
      socket.send(textOf(message));
    },
    close: (code, reason) => socket.close(code, reason),
  };
}

export interface Served {
  port: number;
  rooms: ReadonlyMap<string, unknown>;
  stop(): Promise<void>;
}

export function serve(options: Partial<ServeOptions> = {}): Promise<Served> {
  const settings = { ...DEFAULTS, ...options };
  const rooms = new Map<string, Room>();

  const hostOf = (room: Room): RoomHost => ({
    connections: () => [...room.connections.values()],
    // A copy: the rules change what they load, and only sometimes save it.
    load: () => structuredClone(room.record),
    save: (record) => void (room.record = record),
    now: () => Date.now(),
    limits: settings,
  });

  const http = createServer((_, response) => {
    response.writeHead(200, { "Content-Type": "text/plain" });
    response.end("This is a Sprocket rooms server.\n");
  });
  const sockets = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE });

  http.on("upgrade", (request, socket, head) => {
    const refuse = (status: string) =>
      socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
    socket.on("error", () => socket.destroy());
    const code = /^\/rooms\/([\w-]+)$/.exec(request.url?.split("?")[0] ?? "")?.[1] ?? "";
    if (!code || cleanOwnCode(code) !== code) return refuse("404 Not Found");
    const { origins } = settings;
    if (origins.length && !origins.includes(request.headers.origin ?? ""))
      return refuse("403 Forbidden");
    const before = rooms.get(code);
    if (
      sockets.clients.size >= MAX_SOCKETS ||
      (!before && rooms.size >= MAX_ROOMS) ||
      // Enough for a full room while everyone in it connects again.
      (before?.connections.size ?? 0) >= settings.players * 3
    )
      return refuse("503 Service Unavailable");
    sockets.handleUpgrade(request, socket, head, (line) => {
      const room = rooms.get(code) ?? { connections: new Map<string, Connection>() };
      rooms.set(code, room);
      const host = hostOf(room);
      const connection = connectionOf(line);
      room.connections.set(connection.id, connection);
      connected(host, connection);
      line.on("message", (data, isBinary) => {
        let message;
        try {
          message = clientMessage.safeParse(
            isBinary ? undefined : JSON.parse((data as Buffer).toString()),
          );
        } catch {
          message = undefined;
        }
        if (message?.success) void received(host, connection, message.data);
        else line.close(1008, "That isn't a room message.");
      });
      line.on("error", () => line.terminate());
      line.on("close", () => {
        room.connections.delete(connection.id);
        void disconnected(host, connection);
        if (!room.record && !room.connections.size) rooms.delete(code);
      });
    });
  });

  const tidying = setInterval(() => {
    for (const [code, room] of rooms)
      if (!room.connections.size && (!room.record || isOver(room.record, Date.now())))
        rooms.delete(code);
  }, TIDY_EVERY);

  return new Promise((resolve, reject) => {
    http.once("error", reject);
    http.listen(settings.port, () => {
      const address = http.address();
      resolve({
        port: typeof address === "object" && address ? address.port : settings.port,
        rooms,
        stop: async () => {
          clearInterval(tidying);
          for (const line of sockets.clients) line.terminate();
          await new Promise((done) => http.close(done));
        },
      });
    });
  });
}
