import { and, db, eq, inArray, sql } from "void/db";
import { cloudValue, rateLimit } from "../../db/schema.ts";
import { signedIn } from "../account/session.ts";
import { LIMITS, readChanges } from "./changes.ts";

// Server only: Cloud Blocks' part, `/api/x/sprocket.cloud-blocks/<project>`, a signed-in person's cloud variables for one project (ADR 0043).

const NO_STORE = { "Cache-Control": "no-store" };
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: NO_STORE });
const fail = (error: string, status: number) => reply({ error }, status);

const PROJECT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const HOUR = 60 * 60 * 1000;

async function overLimit(key: string) {
  const window = Math.floor(Date.now() / HOUR);
  const [row] = await db
    .insert(rateLimit)
    .values({ key, window, count: 1 })
    .onConflictDoUpdate({
      target: rateLimit.key,
      set: {
        count: sql`case when ${rateLimit.window} = ${window} then ${rateLimit.count} + 1 else 1 end`,
        window,
      },
    })
    .returning({ count: rateLimit.count });
  return (row?.count ?? 0) > LIMITS.requests;
}

export async function serveCloud(request: Request, projectId: string): Promise<Response> {
  if (!PROJECT_ID.test(projectId)) return fail("That isn't a project.", 404);
  const origin = request.headers.get("origin");
  if (request.method !== "GET" && origin && origin !== new URL(request.url).origin) {
    // The desktop app sends a bearer token, never cookies, so its origin is fine (server.ts).
    if (!request.headers.get("authorization")) return fail("Not allowed from another site.", 403);
  }
  const account = await signedIn(request).catch(() => undefined);
  if (account === undefined) return fail("Couldn't reach the account server.", 503);
  if (!account) return fail("Sign in to keep data in the cloud.", 401);
  return serveValues(request, projectId, account.userId, `cloud:${account.userId}`);
}

/** Reads or changes one person's values for one project, for whoever may: them, or an app they signed in to (ADR 0065). */
export async function serveValues(
  request: Request,
  projectId: string,
  userId: string,
  limitKey: string,
): Promise<Response> {
  if (await overLimit(limitKey)) return fail("Too many requests. Try again in a while.", 429);
  const mine = and(eq(cloudValue.userId, userId), eq(cloudValue.projectId, projectId));

  if (request.method === "GET") {
    const rows = await db
      .select({ key: cloudValue.key, value: cloudValue.value })
      .from(cloudValue)
      .where(mine);
    return reply({ values: Object.fromEntries(rows.map((r) => [r.key, r.value])) });
  }

  const text = await request.text();
  if (text.length > LIMITS.body) return fail("That's too much to save at once.", 413);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return fail("Send JSON.", 400);
  }
  const changes = readChanges(body);
  if (typeof changes === "string") return fail(changes, 400);
  const removed = Object.keys(changes).filter((k) => changes[k] === null);
  const kept = Object.entries(changes).filter((e): e is [string, string] => e[1] !== null);
  if (removed.length)
    await db.delete(cloudValue).where(and(mine, inArray(cloudValue.key, removed)));
  if (kept.length) {
    const existing = await db.select({ key: cloudValue.key }).from(cloudValue).where(mine);
    const keys = new Set([...existing.map((r) => r.key), ...kept.map(([k]) => k)]);
    if (keys.size > LIMITS.keys)
      return fail("This project keeps too many values in the cloud.", 413);
    const updatedAt = new Date();
    for (const [key, value] of kept)
      await db
        .insert(cloudValue)
        .values({ userId, projectId, key, value, updatedAt })
        .onConflictDoUpdate({
          target: [cloudValue.userId, cloudValue.projectId, cloudValue.key],
          set: { value, updatedAt },
        });
  }
  return reply({ ok: true });
}
