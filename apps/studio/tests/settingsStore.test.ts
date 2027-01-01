import { beforeEach, expect, test, vi } from "vite-plus/test";
import { cloudProject, syncedSettings as sizes } from "../db/schema.ts";
import { memoryD1 } from "./d1.ts";

const at = vi.hoisted(() => ({
  user: "ana" as string | null,
  files: new Map<string, Uint8Array>(),
  d1: undefined as unknown,
}));

vi.mock("cloudflare:workers", () => ({ env: {}, waitUntil: () => {} }));
vi.mock("void/storage", () => ({
  storage: {
    get: async (key: string) => {
      const bytes = at.files.get(key);
      return bytes ? new Response(new Uint8Array(bytes)) : null;
    },
    put: async (key: string, bytes: Uint8Array) => void at.files.set(key, bytes),
    delete: async (key: string) => void at.files.delete(key),
  },
}));
vi.mock("../src/account/session.ts", () => ({
  signedIn: async () => at.user && { userId: at.user },
}));
vi.mock("void/db", async (actual) => {
  const real = await actual<typeof import("void/db")>();
  const db = new Proxy({}, { get: (_, key) => Reflect.get(real.createDb(at.d1 as never), key) });
  return { ...real, db };
});

const { db } = await import("void/db");
const { BUDGET, fitsBudget } = await import("../src/cloud/budget.ts");
const { deleteSyncedSettings, serveSettings, SETTINGS_LIMITS, syncedSettings } =
  await import("../src/account/settingsStore.ts");

const URL = "http://studio.test/api/account/settings";
const save = (user: string, body: string) => {
  at.user = user;
  return serveSettings(new Request(URL, { method: "PUT", body }));
};
const saved = async () =>
  Object.fromEntries((await db.select().from(sizes)).map(({ userId, size }) => [userId, size]));
/** Fills Sprocket Cloud, except for this many bytes. */
const leave = (bytes: number) =>
  db.insert(cloudProject).values({
    userId: "zoe",
    projectId: "p",
    name: "Big",
    size: BUDGET.bytes - bytes,
    updatedAt: new Date(1),
  } as typeof cloudProject.$inferInsert);

beforeEach(() => {
  at.d1 = memoryD1();
  at.files.clear();
});

test("a settings file's size in bytes is kept, replaced, and deleted with it", async () => {
  expect((await save("ana", JSON.stringify({ theme: "dark", note: "é" }))).status).toBe(200);
  const first = at.files.get("settings/ana.json")!.byteLength;
  expect(await saved()).toEqual({ ana: first });
  await save("ana", JSON.stringify({ theme: "a longer one, with an emoji 🚀" }));
  const second = at.files.get("settings/ana.json")!.byteLength;
  expect(second).not.toBe(first);
  expect(await saved()).toEqual({ ana: second });
  expect(await syncedSettings("ana")).toEqual({ theme: "a longer one, with an emoji 🚀" });
  await save("ben", "{}");
  await deleteSyncedSettings("ana");
  expect(Object.keys(await saved())).toEqual(["ben"]);
});

test("settings count toward the cap for everyone else, and not twice for their owner", async () => {
  await db.insert(sizes).values({ userId: "ana", size: 600 });
  await leave(1000);
  expect(await fitsBudget({}, 400)).toBe(true);
  expect(await fitsBudget({}, 401)).toBe(false);
  expect(await fitsBudget({ settings: "ana" }, 1000)).toBe(true);
  expect(await fitsBudget({ settings: "ana" }, 1001)).toBe(false);
});

test("a full Sprocket Cloud refuses new settings, and keeps the old ones", async () => {
  await save("ana", '{"theme":"dark"}');
  const { ana } = await saved();
  await leave(ana!);
  expect((await save("ben", "{}")).status).toBe(507);
  expect((await save("ana", JSON.stringify({ theme: "x".repeat(200) }))).status).toBe(507);
  expect(await syncedSettings("ana")).toEqual({ theme: "dark" });
  expect((await save("ana", '{"theme":"dusk"}')).status).toBe(200);
  expect([...at.files.keys()]).toEqual(["settings/ana.json"]);
});

test("the limit is in bytes, not characters", async () => {
  const wide = JSON.stringify({ note: "é".repeat(SETTINGS_LIMITS.bytes / 2) });
  expect(wide.length).toBeLessThan(SETTINGS_LIMITS.bytes);
  expect((await save("ana", wide)).status).toBe(413);
  expect(at.files.size).toBe(0);
  expect((await save("ana", "{}")).status).toBe(200);
  for (const bad of ["[]", "{", ""]) expect((await save("ana", bad)).status).toBe(400);
});
