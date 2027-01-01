import { beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { publicProject, sharedProject } from "../db/schema.ts";
import { memoryD1 } from "./d1.ts";

const at = vi.hoisted(() => ({
  account: {} as Record<string, unknown>,
  env: { APPS_SECRET: "only-for-tests" } as Record<string, unknown>,
  d1: undefined as unknown,
}));

vi.mock("cloudflare:workers", () => ({ env: at.env, waitUntil: () => {} }));
vi.mock("void/storage", () => ({
  storage: {
    get: async () => null,
    put: async () => {},
    delete: async () => {},
    list: async () => ({ objects: [], truncated: false }),
  },
}));
vi.mock("void/db", async (actual) => {
  const real = await actual<typeof import("void/db")>();
  const db = new Proxy({}, { get: (_, key) => Reflect.get(real.createDb(at.d1 as never), key) });
  return { ...real, db };
});

const { serveShared } = await import("../src/cloud/shares.ts");
const { sharingBanned } = await import("../src/cloud/sharingBans.ts");
const { signedIn, signedInOrBanned } = await import("../src/account/session.ts");
const { serveEverything } = await import("../src/account/everything.ts");
const { db } = await import("void/db");

const SHARE = "abcdefghijkmnpqrstuv";
const HOUR = 60 * 60 * 1000;

const site = (path: string, method = "GET", body?: unknown, secret = "only-for-tests") =>
  serveShared(
    new Request(`http://studio.test/api/shared/${path}`, {
      method,
      headers: { "x-sprocket-apps-secret": secret },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    }),
    path,
  );
const open = () => serveShared(new Request(`http://studio.test/api/shared/${SHARE}`), SHARE);
const listed = async () => (await (await site("listed/me")).json()).projects.length;

beforeEach(async () => {
  at.d1 = memoryD1();
  const now = new Date();
  await db.insert(sharedProject).values({
    id: SHARE,
    userId: "me",
    projectId: "p1",
    name: "Game",
    username: "sam",
    size: 1,
    version: 1,
    listed: true,
    audience: "public",
    createdAt: now,
    updatedAt: now,
  });
  await db.insert(publicProject).values({ shareId: SHARE });
});

describe("what someone shared", () => {
  test("is hidden during a week without sharing, and comes back by time alone", async () => {
    expect([(await open()).status, await listed()]).toEqual([200, 1]);
    expect((await site("ban/me", "POST", { until: Date.now() + HOUR })).status).toBe(200);
    expect([(await open()).status, await listed()]).toEqual([404, 0]);
    expect(await sharingBanned("you")).toBe(false);
    vi.useFakeTimers({ now: Date.now() + 2 * HOUR, toFake: ["Date"] });
    expect([(await open()).status, await listed()]).toEqual([200, 1]);
    vi.useRealTimers();
  });

  test("is hidden while an organization manages the account, apart from any ban", async () => {
    expect((await site("pause/me", "POST", undefined, "wrong-secret-00")).status).toBe(404);
    expect((await site("pause/me", "POST")).status).toBe(200);
    await site("pause/me", "POST");
    expect([(await open()).status, await listed()]).toEqual([404, 0]);
    const picked = async () =>
      (await (await site("picked", "POST", { ids: [SHARE] })).json()).projects.length;
    expect(await picked()).toBe(0);
    await site("ban/me", "POST", { until: Date.now() + HOUR });
    await site("ban/me", "DELETE");
    expect((await open()).status).toBe(404);
    await site("pause/me", "DELETE");
    expect([(await open()).status, await listed(), await picked()]).toEqual([200, 1, 1]);
  });

  test("is hidden without an end by a ban, until it's lifted", async () => {
    await site("ban/me", "POST", { until: Date.now() - HOUR });
    expect(await sharingBanned("me")).toBe(false);
    await site("ban/me", "POST", { until: null });
    expect(await sharingBanned("me")).toBe(true);
    expect((await site("ban/me", "DELETE")).status).toBe(200);
    expect((await site("ban/me", "DELETE")).status).toBe(200);
    expect((await open()).status).toBe(200);
  });
});

test("only the site can change it, and it has to say when it ends", async () => {
  for (const secret of ["", "wrong", "only-for-testz"])
    expect((await site("ban/me", "POST", { until: null }, secret)).status).toBe(404);
  for (const body of [{}, { until: "soon" }, { until: 0 }, { until: 1.5 }, null])
    expect((await site("ban/me", "POST", body)).status).toBe(400);
  expect((await site("ban/", "POST", { until: null })).status).toBe(404);
  expect((await site("ban/me")).status).toBe(405);
  expect(await sharingBanned("me")).toBe(false);
});

test("a banned account is signed out, except to download and delete", async () => {
  const answer = (account: object) =>
    vi.stubGlobal("fetch", async () => Response.json({ plan: null, features: [], ...account }));
  const request = () => new Request("http://studio.test/api/account/everything");
  answer({ user: null, banned: { id: "me", email: "sam@x.test", username: "sam" } });
  expect(await signedIn(request())).toBeNull();
  expect(await signedInOrBanned(request())).toEqual({ userId: "me" });
  expect(await (await serveEverything(request())).json()).toMatchObject({
    shares: [{ id: SHARE }],
  });
  answer({ user: null });
  expect(await signedInOrBanned(request())).toBeNull();
  expect((await serveEverything(request())).status).toBe(401);
  vi.unstubAllGlobals();
});

test("the site can delete what the studio keeps for an account, and only the site", async () => {
  expect((await site("account/me", "DELETE", undefined, "wrong")).status).toBe(404);
  expect((await site("account/me", "GET")).status).toBe(404);
  expect((await open()).status).toBe(200);
  expect(await (await site("account/me", "DELETE")).json()).toEqual({ ok: true });
  expect((await open()).status).toBe(404);
});
