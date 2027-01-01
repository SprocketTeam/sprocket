import { cleanCode, type ServerMessage } from "@sprocket/multiplayer";
import {
  connected,
  disconnected,
  overAt,
  received,
  type Connection,
  type ConnectionState,
  type RoomHost,
  type RoomRecord,
} from "@sprocket/multiplayer/room";
import { hasInvite, hasRudeWord, publicTextProblem } from "@sprocket/safety/text";
import { env } from "void/env";
import { defineRoom, type RoomContext } from "void/ws";
import { clientMessage, serverMessage } from "@sprocket/multiplayer/messages";
import { publicListOf } from "../../src/publicList.ts";
import { DOMAIN, studio } from "../../src/studio.ts";

// One room per code, each a Durable Object. The rules are in @sprocket/multiplayer/room; this
// gives them Void's sockets and storage.

const RECORD = "room";
// Enough for a full room while everyone in it connects again.
const MAX_CONNECTIONS = 24;

/** How often a room with people in it looks again, in case the server never heard them go. */
const LOOK_AGAIN = 24 * 60 * 60_000;

type Context = RoomContext<ServerMessage>;

const adapt = (connection: Context["connection"]): Connection => ({
  id: connection.id,
  get state() {
    return connection.state as ConnectionState | undefined;
  },
  setState: (state) => connection.setState(state),
  send: (message) => connection.send(message),
  close: (code, reason) => connection.close(code, reason),
});

function publicList(code: string) {
  const at = env.PUBLIC_ROOMS_OFF || env.ROOMS_OFF ? undefined : studio();
  return at && publicListOf(at, code);
}

const hostOf = (ctx: Context): RoomHost => ({
  connections: () => [...ctx.room.getConnections()].map(adapt),
  load: () => ctx.storage.kv.get<RoomRecord>(RECORD),
  save: (record) => ctx.storage.kv.put(RECORD, record),
  now: () => Date.now(),
  allowsName: (name) => !hasRudeWord(name) && !hasInvite(name),
  allowsText: (text) => !publicTextProblem(text, "It", DOMAIN),
  publicList: publicList(ctx.params.code!),
});

/** Deletes what the room kept once nobody can come back to it. `alarm.ts` calls it. */
const alarms = {
  async onAlarm(state: DurableObjectState) {
    const { storage } = state;
    if (state.getWebSockets().length) return storage.setAlarm(Date.now() + LOOK_AGAIN);
    const record = storage.kv.get<RoomRecord>(RECORD);
    const over = record && overAt(record);
    if (over && over > Date.now()) return storage.setAlarm(over);
    await storage.deleteAll();
  },
};

export default defineRoom({
  name: "rooms",
  messages: { client: clientMessage, server: serverMessage },
  // Anyone may connect: exported games run on any site, without an account.
  onBeforeConnect(ctx) {
    if (env.ROOMS_OFF) return new Response("Multiplayer is off right now.", { status: 503 });
    if (cleanCode(ctx.params.code) !== ctx.params.code)
      // Not a 404: Void then looks for a static file, and that crashes the local server on a socket.
      return new Response("That isn't a room code.", { status: 400 });
    if ([...ctx.room.getConnections()].length >= MAX_CONNECTIONS)
      return new Response("That room is full.", { status: 429 });
  },
  async onConnect(ctx) {
    const from = ctx.request.headers.get("cf-connecting-ip") ?? undefined;
    connected(hostOf(ctx), adapt(ctx.connection), from);
    if ((await ctx.storage.getAlarm()) === null)
      await ctx.storage.setAlarm(Date.now() + LOOK_AGAIN);
  },
  onMessage(ctx, message) {
    return received(hostOf(ctx), adapt(ctx.connection), message);
  },
  async onClose(ctx) {
    await disconnected(hostOf(ctx), adapt(ctx.connection));
    const record = ctx.storage.kv.get<RoomRecord>(RECORD);
    const over = record && overAt(record);
    if (over) await ctx.storage.setAlarm(over);
  },
  ...alarms,
});
