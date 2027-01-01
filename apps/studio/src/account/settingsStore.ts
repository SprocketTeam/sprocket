import { db, eq } from "void/db";
import { storage } from "void/storage";
import * as schema from "../../db/schema.ts";
import { CLOUD_FULL, CLOUD_OFF, fitsBudget, spend } from "../cloud/budget.ts";
import { overLimit } from "../cloud/projects.ts";
import { isRecord } from "../isRecord.ts";
import { signedIn } from "./session.ts";

// Server only: `/api/account/settings`, the settings that follow someone's account. The studio
// checks every value before using it, so this only keeps the JSON and its time.

const NO_STORE = { "Cache-Control": "no-store" };
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: NO_STORE });
const fail = (error: string, status: number) => reply({ error }, status);

export const SETTINGS_LIMITS = { bytes: 2 * 1024 * 1024, perHour: 600 };

const keyFor = (userId: string) => `settings/${userId}.json`;

export async function syncedSettings(userId: string): Promise<unknown> {
  const object = await storage.get(keyFor(userId));
  const saved = (await object?.json().catch(() => null)) as unknown;
  return isRecord(saved) ? (saved.data ?? null) : null;
}

export async function deleteSyncedSettings(userId: string) {
  await storage.delete(keyFor(userId));
  await db.delete(schema.syncedSettings).where(eq(schema.syncedSettings.userId, userId));
}

export async function serveSettings(request: Request): Promise<Response> {
  const origin = request.headers.get("origin");
  if (request.method !== "GET" && origin && origin !== new URL(request.url).origin) {
    if (!request.headers.get("authorization")) return fail("Not allowed from another site.", 403);
  }
  const account = await signedIn(request).catch(() => undefined);
  if (account === undefined) return fail("Couldn't reach the account server.", 503);
  if (!account) return fail("Sign in to sync settings.", 401);
  const key = keyFor(account.userId);

  if (request.method === "GET") {
    if (!(await spend("read"))) return fail(CLOUD_OFF, 503);
    const object = await storage.get(key);
    if (!object) return reply({ updatedAt: null, data: null });
    const saved = (await object.json().catch(() => null)) as unknown;
    if (!isRecord(saved)) return reply({ updatedAt: null, data: null });
    return reply({ updatedAt: saved.updatedAt ?? null, data: saved.data ?? null });
  }

  if (await overLimit(`settings:${account.userId}`, SETTINGS_LIMITS.perHour))
    return fail("Too many syncs. Try again in a while.", 429);
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > SETTINGS_LIMITS.bytes) return fail("Your settings are too big to sync.", 413);
  const sent = await request.arrayBuffer();
  if (sent.byteLength > SETTINGS_LIMITS.bytes)
    return fail("Your settings are too big to sync.", 413);
  let data: unknown;
  try {
    data = JSON.parse(new TextDecoder().decode(sent));
  } catch {
    return fail("Send the settings as JSON.", 400);
  }
  if (!isRecord(data)) return fail("Send the settings as JSON.", 400);
  const updatedAt = Date.now();
  const file = new TextEncoder().encode(JSON.stringify({ updatedAt, data }));
  if (!(await fitsBudget({ settings: account.userId }, file.byteLength)))
    return fail(CLOUD_FULL, 507);
  if (!(await spend("write"))) return fail(CLOUD_OFF, 503);
  await storage.put(key, file, { httpMetadata: { contentType: "application/json" } });
  await db
    .insert(schema.syncedSettings)
    .values({ userId: account.userId, size: file.byteLength })
    .onConflictDoUpdate({
      target: schema.syncedSettings.userId,
      set: { size: file.byteLength },
    });
  return reply({ ok: true, updatedAt });
}
