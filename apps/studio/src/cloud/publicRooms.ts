import { env } from "cloudflare:workers";
import { cleanCode, MOST_PLAYERS } from "@sprocket/multiplayer";
import { and, db, desc, eq, gt, lt, sql } from "void/db";
import { publicRoom, rateLimit } from "../../db/schema.ts";
import { bump } from "./budget.ts";
import { fail, NO_STORE, OPEN, type Share } from "./shareStore.ts";
import { visitorOver } from "./visitors.ts";

// Server only: the public rooms of a shared project (ADR 0091). Players read the list, and only the
// rooms server changes it. It never has a name in it.

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const ADDED = "public-rooms";

export const PUBLIC_ROOMS = {
  /** The rooms server says every 10 minutes that a room is still there. */
  fresh: 25 * MINUTE,
  inProject: 30,
  /** With `addsPerDay`, keeps the database under its 100,000 free writes a day (ADR 0091). */
  inAll: 100,
  /** Rooms put on a list, also ones that come back to it. */
  addsPerDay: 4000,
  /** New ones from one network address. */
  opensPerHour: 10,
};

async function fromRoomsServer(request: Request): Promise<boolean> {
  const kept = env.MATCHES_SECRET;
  const secret = typeof kept === "string" && kept ? kept : import.meta.env.DEV ? "development" : "";
  const given = request.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  if (!secret) return false;
  const [a, b] = await Promise.all(
    [given, secret].map(
      async (text) =>
        new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))),
    ),
  );
  return a!.reduce((different, byte, i) => different | (byte ^ b![i]!), 0) === 0;
}

const freshSince = () => new Date(Date.now() - PUBLIC_ROOMS.fresh);

async function list(shareId: string) {
  return db
    .select({
      code: publicRoom.code,
      players: publicRoom.players,
      capacity: publicRoom.capacity,
    })
    .from(publicRoom)
    .where(
      and(
        eq(publicRoom.shareId, shareId),
        gt(publicRoom.seenAt, freshSince()),
        lt(publicRoom.players, publicRoom.capacity),
      ),
    )
    .orderBy(desc(publicRoom.players), publicRoom.createdAt)
    .limit(PUBLIC_ROOMS.inProject);
}

const isCount = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= 1 && (value as number) <= MOST_PLAYERS;

/** 200: it's on the list. 403: never ask again. 429: there's no space on the list now. */
async function change(request: Request, shareId: string): Promise<Response> {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const { code, players, capacity, from } = body ?? {};
  if (typeof code !== "string" || !code || cleanCode(code) !== code)
    return fail("Send a room code.", 400);
  const isIt = and(eq(publicRoom.code, code), eq(publicRoom.shareId, shareId));
  if (body?.closed === true) {
    await db.delete(publicRoom).where(isIt);
    return Response.json({ ok: true }, { headers: NO_STORE });
  }
  if (!isCount(players) || !isCount(capacity)) return fail("Send the players and capacity.", 400);
  const now = new Date();
  const [known] = await db
    .update(publicRoom)
    .set({ players, capacity, seenAt: now })
    .where(isIt)
    .returning({ code: publicRoom.code });
  if (known) return Response.json({ ok: true }, { headers: NO_STORE });

  if (typeof from === "string" && from) {
    const visitor = new Request(request.url, { headers: { "cf-connecting-ip": from } });
    if (await visitorOver(visitor, "public-room", PUBLIC_ROOMS.opensPerHour))
      return fail("Too many public rooms from here.", 403);
  }
  await db.delete(publicRoom).where(lt(publicRoom.seenAt, freshSince()));
  const [open] = await db
    .select({
      all: sql<number>`count(*)`,
      here: sql<number>`coalesce(sum(${publicRoom.shareId} = ${shareId}), 0)`,
    })
    .from(publicRoom);
  if (!open || open.all >= PUBLIC_ROOMS.inAll || open.here >= PUBLIC_ROOMS.inProject)
    return fail("The list is full.", 429);
  const today = Math.floor(Date.now() / DAY);
  const [added] = await db
    .select({ count: rateLimit.count })
    .from(rateLimit)
    .where(and(eq(rateLimit.key, ADDED), eq(rateLimit.window, today)));
  if (added && added.count >= PUBLIC_ROOMS.addsPerDay) return fail("The list is full.", 429);
  await bump(ADDED, today);
  const row = { shareId, players, capacity, createdAt: now, seenAt: now };
  await db
    .insert(publicRoom)
    .values({ code, ...row })
    .onConflictDoUpdate({ target: publicRoom.code, set: row });
  return Response.json({ ok: true }, { headers: NO_STORE });
}

/** `/api/shared/<id>/rooms`: GET for anyone who plays it, POST for the rooms server. */
export async function servePublicRooms(
  request: Request,
  share: Pick<Share, "id" | "removedAt" | "hiddenAt">,
): Promise<Response> {
  if (share.removedAt || share.hiddenAt)
    return fail("This project isn't shared anymore.", 404, OPEN);
  if (request.method === "GET")
    return Response.json({ rooms: await list(share.id) }, { headers: OPEN });
  if (request.method !== "POST" || !(await fromRoomsServer(request)))
    return fail("Nothing here.", 404);
  return change(request, share.id);
}
