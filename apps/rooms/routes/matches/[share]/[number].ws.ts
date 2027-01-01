import { MAX_MATCHES, type ServerMessage } from "@sprocket/multiplayer";
import { Match, MATCH_LIMITS, readServerFiles, TICKS } from "@sprocket/multiplayer/match";
import { clientMessage, serverMessage } from "@sprocket/multiplayer/messages";
import { refuse, type Connection, type ConnectionState } from "@sprocket/multiplayer/room";
import { hasInvite, hasRudeWord } from "@sprocket/safety/text";
import { env } from "void/env";
import { defineRoom, type RoomContext } from "void/ws";
import { studio } from "../../../src/studio.ts";

// Matches (ADR 0067): one Durable Object for each, running a shared project's server scripts. A match
// is only in memory, so one that restarts begins again.

const SHARE = /^[2-9a-z]{20}$/;
// Enough for a full match while everyone in it connects again.
const MAX_CONNECTIONS = MATCH_LIMITS.players * 2 + 8;
/** A match that hasn't ticked for this long lost its timer when its object restarted. */
const STALE = 5_000;

type Context = RoomContext<ServerMessage>;

interface Running {
  match: Match;
  version: number;
  tickedAt: number;
}

const running = new Map<string, Promise<Running | undefined>>();

const adapt = (connection: Context["connection"]): Connection => ({
  id: connection.id,
  get state() {
    return connection.state as ConnectionState | undefined;
  },
  setState: (state) => connection.setState(state),
  send: (message) => connection.send(message),
  close: (code, reason) => connection.close(code, reason),
});

/** The project's server scripts, and some minutes to run them, or undefined when there are none left. */
async function lease(share: string) {
  const at = studio();
  if (!at || env.MATCHES_OFF || env.ROOMS_OFF) return undefined;
  try {
    const answer = await fetch(`${at.url}/api/shared/${share}/match`, {
      method: "POST",
      headers: { authorization: `Bearer ${at.secret}` },
    });
    if (!answer.ok) return undefined;
    return (await answer.json()) as { version: number; minutes: number; files: string };
  } catch {
    return undefined;
  }
}

async function begin(ctx: Context, key: string): Promise<Running | undefined> {
  const { share } = ctx.params as { share: string };
  const first = await lease(share);
  if (!first) return undefined;
  const { room } = ctx;
  const match = new Match(readServerFiles(first.files) ?? [], {
    connections: () => [...room.getConnections()].map(adapt),
    allowsName: (name) => !hasRudeWord(name) && !hasInvite(name),
  });
  if (match.ended)
    console.warn("A match couldn't start", share, match.problems.slice(0, 3).join(" "));
  const now: Running = { match, version: first.version, tickedAt: Date.now() };
  let until = Date.now() + first.minutes * 60_000;
  let ticking = false;
  const timer = setInterval(async () => {
    if (ticking) return;
    ticking = true;
    try {
      now.tickedAt = Date.now();
      if (now.tickedAt > until && !match.ended) {
        // Set first, so a slow answer isn't asked for twice.
        until = Infinity;
        void lease(share).then((more) => {
          if (more) until = Date.now() + more.minutes * 60_000;
          else void match.end("off");
        });
      }
      await match.tick();
    } catch (error) {
      console.error("A match stopped", share, error);
      await match.end("broken");
    } finally {
      ticking = false;
      if (match.ended) {
        clearInterval(timer);
        running.delete(key);
      }
    }
  }, 1000 / TICKS);
  return now;
}

async function matchOf(ctx: Context): Promise<Running | undefined> {
  const { share, number } = ctx.params as { share: string; number: string };
  const key = `${share}/${number}`;
  const found = running.get(key);
  if (found) {
    const now = await found;
    if (now && !now.match.ended && Date.now() - now.tickedAt < STALE) return now;
    if (running.get(key) === found) running.delete(key);
  }
  let next = running.get(key);
  if (!next) running.set(key, (next = begin(ctx, key)));
  const now = await next;
  if (!now) running.delete(key);
  return now;
}

export default defineRoom({
  name: "matches",
  messages: { client: clientMessage, server: serverMessage },
  // Anyone with the link plays without an account.
  onBeforeConnect(ctx) {
    const { share, number } = ctx.params;
    const nth = Number(number);
    if (!SHARE.test(share) || String(nth) !== number || nth < 1 || nth > MAX_MATCHES)
      // Not a 404, for the same reason as in rooms.
      return new Response("There's no match here.", { status: 400 });
    if ([...ctx.room.getConnections()].length >= MAX_CONNECTIONS)
      return new Response("That match is full.", { status: 429 });
  },
  async onMessage(ctx, message) {
    const connection = adapt(ctx.connection);
    // Only someone joining starts a match.
    if (message.type !== "join" && !connection.state?.number) return;
    const now = await matchOf(ctx);
    if (!now) return refuse(connection, "off");
    if (message.type === "join" && message.version !== now.version)
      // An older match still going: they start or find a newer one.
      return refuse(connection, (message.version ?? 0) > now.version ? "over" : "outdated");
    return now.match.receive(connection, message);
  },
  async onClose(ctx) {
    const { share, number } = ctx.params as { share: string; number: string };
    const now = await running.get(`${share}/${number}`);
    await now?.match.disconnect(adapt(ctx.connection));
  },
});
