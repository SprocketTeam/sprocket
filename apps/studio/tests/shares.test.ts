import { beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { b } from "@sprocket/lang";
import { dayOf, MATCHES } from "@sprocket/course";
import { readServerFiles } from "@sprocket/multiplayer/match";
import { strFromU8, unzipSync } from "fflate";
import { fromFile, toFile } from "../src/project/files.ts";
import { cloudTrash, publicProject, rateLimit, shareDay, sharedProject } from "../db/schema.ts";
import { memoryD1 } from "./d1.ts";
import { createNode } from "../src/project/model.ts";
import { oneScene } from "./project.ts";

const at = vi.hoisted(() => ({
  account: { user: null } as Record<string, unknown>,
  files: new Map<string, ArrayBuffer>(),
  env: {} as Record<string, unknown>,
  d1: undefined as unknown,
  later: [] as Promise<unknown>[],
  alerts: [] as Record<string, any>[],
  site: 200 as number | null,
  ended: [] as string[],
  answersEnd: (async () => Response.json({ ok: true })) as () => Promise<Response | null>,
  check: ((): Response | null => Response.json({ status: "approved" })) as (
    body: Record<string, unknown>,
  ) => Response | null,
}));

vi.mock("cloudflare:workers", () => ({
  env: at.env,
  waitUntil: (work: Promise<unknown>) => at.later.push(work),
}));
vi.mock("void/storage", () => ({
  storage: {
    put: async (key: string, bytes: ArrayBuffer | string) =>
      void at.files.set(
        key,
        typeof bytes === "string" ? new TextEncoder().encode(bytes).buffer : bytes,
      ),
    delete: async (key: string) => void at.files.delete(key),
    get: async (key: string) => {
      const bytes = at.files.get(key);
      return bytes && { body: new Uint8Array(bytes), text: () => new Response(bytes).text() };
    },
  },
}));
vi.mock("../src/account/session.ts", () => ({ siteAccount: async () => at.account }));
vi.mock("../src/cloud/askSite.ts", () => ({
  askSite: async (path: string, body: Record<string, unknown>) => {
    if (path === "/api/text-check") return at.check(body);
    if (path === "/api/share-ended") {
      at.ended.push(...(body.ids as string[]));
      return at.answersEnd();
    }
    at.alerts.push(body);
    return at.site === null ? null : new Response(null, { status: at.site });
  },
}));
vi.mock("void/db", async (actual) => {
  const real = await actual<typeof import("void/db")>();
  const db = new Proxy({}, { get: (_, key) => Reflect.get(real.createDb(at.d1 as never), key) });
  return { ...real, db };
});

const {
  deleteShares,
  embedsAllowed,
  serveOwnShare,
  serveReports,
  serveShared,
  sharesOf,
  stopSharing,
} = await import("../src/cloud/shares.ts");
const { EXACT_VIEWS, forgetStep } = await import("../src/cloud/views.ts");
const { db } = await import("void/db");

const PROJECT = "11111111-1111-4111-8111-111111111111";
const OWNER = { user: { id: "owner", username: "sam", name: "Sam Smith", email: "sam@x.test" } };
const json = (response: Response) => response.json() as Promise<any>;
const own = (method: string, body?: BodyInit, project = PROJECT) =>
  serveOwnShare(
    new Request(`http://studio.test/api/x/sprocket.cloud/shares/${project}?name=My%20Game`, {
      method,
      body,
    }),
    project,
  );
const ownRequest = (query: string, project: string, body: BodyInit) =>
  new Request(`http://studio.test/api/x/sprocket.cloud/shares/${project}?${query}`, {
    method: "POST",
    body,
  });
const visit = (path: string, init?: RequestInit) =>
  serveShared(new Request(`http://studio.test/api/shared/${path}`, init), path.split("?")[0]!);
const reports = (body?: unknown) =>
  serveReports(
    new Request("http://studio.test/api/reports", {
      ...(body !== undefined && { method: "POST", body: JSON.stringify(body) }),
    }),
  );
const OTHER = "22222222-2222-4222-8222-222222222222";
const share = async (body: BodyInit = "v1", project = PROJECT) =>
  (await json(await own("POST", body, project))).share;

beforeEach(() => {
  at.d1 = memoryD1();
  at.later.length = 0;
  at.alerts.length = 0;
  at.ended.length = 0;
  at.answersEnd = async () => Response.json({ ok: true });
  at.site = 200;
  at.files.clear();
  at.account = OWNER;
  for (const name of Object.keys(at.env)) delete at.env[name];
});

describe("sharing by link", () => {
  test("visitors get the version from when it was shared, until the owner updates it", async () => {
    const { id, version } = await share("v1");
    expect(version).toBe(1);
    expect(await (await visit(`${id}/file`)).text()).toBe("v1");
    const updated = await share("v2");
    expect(updated).toMatchObject({ id, version: 2 });
    expect(await (await visit(`${id}/file`)).text()).toBe("v2");
  });

  test("visitors see the username, never the name, email, or account", async () => {
    const { id } = await share();
    const text = await (await visit(id)).text();
    expect(JSON.parse(text)).toMatchObject({ name: "My Game", username: "sam" });
    expect(text).not.toMatch(/Smith|x\.test|owner|1111/);
  });

  test("stopping ends the link, and sharing again makes a new one", async () => {
    const { id } = await share();
    await own("DELETE");
    expect((await visit(id)).status).toBe(404);
    expect(at.files.size).toBe(0);
    expect((await share()).id).not.toBe(id);
  });

  test("deleting the cloud project or the account ends the link", async () => {
    const first = await share();
    await stopSharing("owner", PROJECT);
    expect((await visit(first.id)).status).toBe(404);
    const second = await share();
    await deleteShares("owner");
    expect((await visit(second.id)).status).toBe(404);
    expect(at.files.size).toBe(0);
  });

  test("someone else can't see, change, or stop it", async () => {
    const { id } = await share("v1");
    at.account = { user: { id: "other", username: "kim" } };
    expect((await json(await own("GET"))).share).toBeNull();
    await own("DELETE");
    expect((await share("theirs")).id).not.toBe(id);
    expect(await (await visit(`${id}/file`)).text()).toBe("v1");
  });

  test("it needs an account that may share, with a username", async () => {
    at.account = { user: null };
    expect((await own("POST", "x")).status).toBe(401);
    at.account = { ...OWNER, sharing: false };
    expect((await own("POST", "x")).status).toBe(403);
    expect((await json(await own("GET"))).allowed).toBe(false);
    at.account = { user: { id: "owner" } };
    expect((await own("POST", "x")).status).toBe(403);
  });

  test("a page on another site can't share or stop", async () => {
    const request = new Request("http://studio.test/api/x/sprocket.cloud/shares/x", {
      method: "DELETE",
      headers: { origin: "https://evil.test" },
    });
    expect((await serveOwnShare(request, PROJECT)).status).toBe(403);
  });

  test("the off switch stops every link", async () => {
    const { id } = await share();
    at.env.SHARING_OFF = "true";
    expect((await visit(id)).status).toBe(404);
    expect((await own("POST", "x")).status).toBe(503);
  });

  test("what's shared counts toward the plan's storage", async () => {
    const { cloudUsage } = await import("../src/account/plan.ts");
    await share("12345");
    expect((await cloudUsage("owner")).bytes).toBe(5);
    // An update replaces what it had, so with 5 bytes left over it can only stay as big.
    await db.insert(cloudTrash).values({
      id: "t",
      userId: "owner",
      projectId: OTHER,
      name: "Old",
      size: 100 * 1024 * 1024 - 5,
      updatedAt: new Date(),
      deletedAt: new Date(),
      file: "old",
    });
    expect((await own("POST", "54321")).status).toBe(200);
    expect((await own("POST", "123456")).status).toBe(403);
    expect((await own("POST", "1", OTHER)).status).toBe(403);
    expect((await cloudUsage("owner")).bytes).toBe(100 * 1024 * 1024);
  });
});

describe("what visitors may do", () => {
  const PLAYER = { headers: { origin: "null" } };
  const VIEWER = { headers: { "x-sprocket-view": "1" } };
  const allow = (access: unknown) =>
    serveOwnShare(
      new Request("http://studio.test/api/x/sprocket.cloud/shares/x", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(access),
      }),
      PROJECT,
    );
  const statuses = async (id: string) =>
    Promise.all(
      [undefined, VIEWER, PLAYER].map(async (init) => (await visit(`${id}/file`, init)).status),
    );

  test("everything, until the owner turns something off", async () => {
    const { id, access } = await share(toFile(oneScene(createNode("Container", "Main"))));
    expect(access).toEqual({ blocks: true, copies: true, embeds: true });
    expect(await statuses(id)).toEqual([200, 200, 200]);
    expect((await json(await allow({ copies: false }))).share.version).toBe(1);
    expect(await statuses(id)).toEqual([403, 200, 200]);
    await allow({ blocks: false });
    expect(await statuses(id)).toEqual([403, 403, 200]);
    expect((await json(await visit(id))).access).toEqual({
      blocks: false,
      copies: false,
      embeds: true,
    });
  });

  test("a copy shows the blocks, so it can't be on without them", async () => {
    await share();
    const changed = await json(await allow({ blocks: false, copies: true }));
    expect(changed.share.access).toMatchObject({ blocks: false, copies: false });
  });

  test("a new version keeps it, and the first one can start with it", async () => {
    const first = await json(
      await serveOwnShare(
        new Request("http://studio.test/x?name=Hop&blocks=true&copies=false&embeds=false", {
          method: "POST",
          body: "v1",
        }),
        PROJECT,
      ),
    );
    const access = { blocks: true, copies: false, embeds: false };
    expect(first.share).toMatchObject({ name: "Hop", access });
    expect(await share("v2")).toMatchObject({ version: 2, access });
  });

  test("only the owner changes it, and only on a shared project", async () => {
    expect((await allow({ copies: false })).status).toBe(404);
    const { id } = await share();
    at.account = { user: { id: "other", username: "kim" } };
    expect((await allow({ copies: false })).status).toBe(404);
    expect(await statuses(id)).toEqual([200, 200, 200]);
  });

  test("embeds are for each project", async () => {
    const { id } = await share();
    expect(await embedsAllowed(id)).toBe(true);
    await allow({ embeds: false });
    expect(await embedsAllowed(id)).toBe(false);
    expect((await visit(`${id}/file`, PLAYER)).status).toBe(200);
  });
});

describe("on a profile", () => {
  const SECRET = "apps-secret-for-tests";
  const post = (query: string, init: RequestInit) =>
    serveOwnShare(
      new Request(`http://studio.test/x?${query}`, { method: "POST", ...init }),
      PROJECT,
    );
  const change = (body: unknown) =>
    post("", { headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const ask = (path: string, init: RequestInit = {}, secret = SECRET) =>
    visit(path, { ...init, headers: { "x-sprocket-apps-secret": secret } });
  const listed = async () => (await json(await ask("listed/owner"))).projects;

  beforeEach(() => void (at.env.APPS_SECRET = SECRET));

  test("a project shows only after its owner turns it on", async () => {
    const { id } = await share();
    expect(await listed()).toEqual([]);
    expect((await json(await change({ listed: true, audience: "public" }))).share).toMatchObject({
      listed: true,
      version: 1,
    });
    expect(await listed()).toEqual([
      { id, number: 1, name: "My Game", updatedAt: expect.any(Number) },
    ]);
    // A new version and a change to the access both keep it.
    await share("v2");
    await change({ copies: false });
    expect(await listed()).toHaveLength(1);
    await change({ listed: false });
    expect(await listed()).toEqual([]);
  });

  test("it's gone when it's taken down, stopped, or sharing is off", async () => {
    const { share: made } = await json(
      await post("name=Hop&listed=true&audience=public", { body: "v1" }),
    );
    expect(await listed()).toHaveLength(1);
    at.env.SHARING_OFF = "true";
    expect(await listed()).toEqual([]);
    delete at.env.SHARING_OFF;
    at.account = { ...OWNER, staff: true };
    await reports({ id: made.id, action: "remove" });
    expect(await listed()).toEqual([]);
    await reports({ id: made.id, action: "restore" });
    await own("DELETE");
    expect(await listed()).toEqual([]);
  });

  test("only the site can ask, and only it can change a username", async () => {
    const { id } = await share();
    const rename = { method: "POST", body: JSON.stringify({ userId: "owner", username: "sam_2" }) };
    for (const secret of ["", "wrong", "x".repeat(SECRET.length)]) {
      expect((await ask("listed/owner", {}, secret)).status).toBe(404);
      expect((await ask("username", rename, secret)).status).toBe(404);
    }
    expect((await json(await visit(id))).username).toBe("sam");
    expect((await ask("username", rename)).status).toBe(200);
    expect((await json(await visit(id))).username).toBe("sam_2");
  });

  test("a name that others can't be shown isn't shared", async () => {
    for (const name of ["sh1t game", "Join discord.gg/abc", "call 555-123-4567"]) {
      const response = await post(`name=${encodeURIComponent(name)}`, { body: "v1" });
      expect(response.status, name).toBe(400);
    }
    expect(at.files.size).toBe(0);
  });
});

describe("reports", () => {
  const send = (id: string, body: unknown) =>
    visit(`${id}/report`, { method: "POST", body: JSON.stringify(body) });

  test("only staff see them, and can take a project down and restore it", async () => {
    const { id } = await share("v1");
    expect((await send(id, { reason: "scam", details: "asks for a password" })).status).toBe(200);
    expect((await reports()).status).toBe(404);
    expect((await reports({ id, action: "remove" })).status).toBe(404);

    at.account = { user: { id: "boss" }, staff: true };
    const [found] = (await json(await reports())).projects;
    expect(found).toMatchObject({ id, username: "sam", removed: null });
    expect(found.reports).toMatchObject([{ reason: "scam", details: "asks for a password" }]);
    expect((await reports({ id, action: "remove", reason: "Asks for passwords" })).status).toBe(
      200,
    );
    expect((await visit(id)).status).toBe(404);
    expect((await visit(`${id}/file`)).status).toBe(404);

    at.account = OWNER;
    expect((await json(await own("GET"))).share.removed).toBe("Asks for passwords");
    expect((await own("POST", "again")).status).toBe(403);
    expect((await own("DELETE")).status).toBe(403);
    await stopSharing("owner", PROJECT);
    expect((await own("POST", "again")).status).toBe(403);

    at.account = { user: { id: "boss" }, staff: true };
    await reports({ id, action: "restore" });
    expect(await (await visit(`${id}/file`)).text()).toBe("v1");
  });

  test("a new username replaces the old one on everything its owner shared", async () => {
    const { id } = await share();
    const rename = { action: "username", username: "sam", newUsername: "player_00000000" };
    expect((await reports(rename)).status).toBe(404);
    at.account = { ...OWNER, staff: true };
    expect((await reports({ action: "username", username: "sam" })).status).toBe(400);
    expect((await reports(rename)).status).toBe(200);
    expect((await json(await visit(id))).username).toBe("player_00000000");
  });

  test("a report needs a known reason, and one visitor can't send many", async () => {
    const { id } = await share();
    expect((await send(id, { reason: "because" })).status).toBe(400);
    const statuses = [];
    for (let i = 0; i < 12; i++) statuses.push((await send(id, { reason: "adult" })).status);
    expect(statuses.filter((s) => s === 200)).toHaveLength(10);
    expect(statuses.at(-1)).toBe(429);
  });
});

describe("who can open it", () => {
  const change = async (body: object) => {
    const response = await serveOwnShare(
      new Request(`http://studio.test/api/x/sprocket.cloud/shares/${PROJECT}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
      PROJECT,
    );
    return (await json(response)).share;
  };
  const cookie = { headers: { cookie: "session=1" } };
  const player = { headers: { origin: "null" } };

  test("one for Sprocket users needs a sign-in, and the player gets the file with a pass", async () => {
    at.env.APPS_SECRET = "only-for-this-test";
    const { id } = await share("v1");
    expect(await change({ audience: "members" })).toMatchObject({ audience: "members" });
    expect((await visit(id)).status).toBe(401);
    expect((await visit(`${id}/file`, player)).status).toBe(401);
    expect(await embedsAllowed(id)).toBe(false);

    const about = await json(await visit(id, cookie));
    expect(about).toMatchObject({ audience: "members", access: { embeds: false } });
    expect(await (await visit(`${id}/file?pass=${about.pass}`, player)).text()).toBe("v1");
    const other = (
      await json(await serveOwnShare(ownRequest("audience=members", OTHER, "other"), OTHER))
    ).share;
    expect((await visit(`${other.id}/file?pass=${about.pass}`, player)).status).toBe(401);
    expect((await visit(`${id}/file?pass=${about.pass.replace(/.$/, "x")}`, player)).status).toBe(
      401,
    );
    at.account = { user: null };
    expect((await visit(id, cookie)).status).toBe(401);
  });

  test("the first public project is 1, a number stays, and it's never used again", async () => {
    const first = await share("a");
    expect(first).toMatchObject({ audience: "link" });
    expect(first.number).toBeUndefined();
    expect((await visit("1")).status).toBe(404);
    expect((await change({ audience: "public" })).number).toBe(1);
    expect(await json(await visit("1"))).toMatchObject({ id: first.id, number: 1 });

    await change({ audience: "link" });
    expect((await visit("1")).status).toBe(404);
    expect((await visit(first.id)).status).toBe(200);
    expect((await change({ audience: "public" })).number).toBe(1);

    await own("DELETE");
    const again = await share("b");
    expect(again.id).not.toBe(first.id);
    expect((await change({ audience: "public" })).number).toBe(2);
    expect((await visit("1")).status).toBe(404);
  });

  test("an audience that doesn't exist changes nothing", async () => {
    await share();
    expect(await change({ audience: "everyone" })).toMatchObject({ audience: "link" });
  });
});

describe("statistics", () => {
  const row = async () => (await db.select().from(sharedProject))[0]!;
  const settled = () => Promise.all(at.later);
  const send = (query: string) => serveOwnShare(ownRequest(query, PROJECT, "v1"), PROJECT);

  test("a share keeps when its project was made, its template, and what it's a copy of", async () => {
    const made = Date.UTC(2026, 10, 3);
    const remixOf = "a".repeat(20);
    await send(`name=Hop&created=${made}&template=simple-platformer&remixOf=${remixOf}`);
    expect(await row()).toMatchObject({
      madeAt: new Date(made),
      template: "simple-platformer",
      remixOf,
    });
    const { createdAt } = await row();
    await send(`name=Hop&created=${Date.now() + 1e9}&template=<b>&remixOf=1`);
    expect(await row()).toMatchObject({ madeAt: null, template: null, remixOf: null, createdAt });
  });

  test("plays and copies count apart, and the preview counts as neither", async () => {
    const { id } = await share();
    await visit(`${id}/file`, { headers: { origin: "null" } });
    await visit(`${id}/file`, { headers: { origin: "null" } });
    await settled();
    expect(await row()).toMatchObject({ views: 1, copied: 0 });
    await visit(`${id}/file`, { headers: { "x-sprocket-view": "1" } });
    await visit(`${id}/file`);
    await settled();
    expect(await row()).toMatchObject({ views: 1, copied: 1 });
  });

  describe("views (ADR 0116)", () => {
    const SECRET = "apps-secret-for-tests";
    const TODAY = dayOf(Date.parse("2027-01-10T12:00:00Z"));
    const from = (address: string) => ({
      headers: { origin: "null", "cf-connecting-ip": address },
    });
    const play = async (id: string, address: string, query = "") => {
      await visit(`${id}/file${query}`, from(address));
      await settled();
    };
    const asSite = (path: string, user?: string) =>
      visit(path, {
        headers: { "x-sprocket-apps-secret": SECRET, ...(user && { "x-sprocket-user": user }) },
      });
    const marks = async () =>
      (await db.select().from(rateLimit)).filter(({ key }) => key.startsWith("seen:"));

    beforeEach(() => {
      vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2027-01-10T12:00:00Z") });
      at.env.APPS_SECRET = SECRET;
      forgetStep();
      return () => {
        vi.useRealTimers();
        forgetStep();
      };
    });

    test("each day has its total, and only the site's server gets them", async () => {
      const { id } = await share();
      await play(id, "10.0.0.1");
      await play(id, "10.0.0.1");
      await play(id, "10.0.0.2");
      vi.setSystemTime(Date.now() + 24 * 60 * 60 * 1000);
      await play(id, "10.0.0.1");
      const { projects } = await json(await asSite(`views/owner?from=${TODAY}`));
      expect(projects).toEqual([
        {
          id,
          name: "My Game",
          views: 3,
          days: [
            [TODAY, 2],
            [TODAY + 1, 1],
          ],
        },
      ]);
      const later = await json(await asSite(`views/owner?from=${TODAY + 1}`));
      expect(later.projects[0].days).toEqual([[TODAY + 1, 1]]);
      expect((await json(await asSite("views/someone"))).projects).toEqual([]);
      expect((await visit("views/owner")).status).toBe(404);
    });

    test("the owner is no visitor, and the site learns who that is", async () => {
      const { id } = await share();
      expect(await json(await asSite(id, "owner"))).toMatchObject({ own: true, views: 0 });
      expect(await json(await asSite(id, "kim"))).not.toHaveProperty("own");
      expect(await json(await visit(id))).not.toHaveProperty("own");
      await play(id, "10.0.0.1", "?own=");
      expect(await db.select().from(shareDay)).toEqual([]);
      expect(await marks()).toEqual([]);
    });

    test("what tells visitors apart has no address in it, and changes with the daily job", async () => {
      const { id } = await share();
      await play(id, "10.0.0.1");
      const [mark] = await marks();
      expect(mark!.key).toMatch(/^seen:[0-9a-f]{24}$/);
      // The job runs at 9:17, and has deleted the mark by then.
      vi.setSystemTime(Date.parse("2027-01-11T09:16:00Z"));
      await play(id, "10.0.0.1");
      expect(await marks()).toHaveLength(1);
      vi.setSystemTime(Date.parse("2027-01-11T09:18:00Z"));
      await play(id, "10.0.0.1");
      expect(await marks()).toHaveLength(2);
    });

    test("on a very busy day, one visitor in ten writes and counts as ten", async () => {
      const { id } = await share();
      await db.insert(shareDay).values({ shareId: "busy", day: TODAY, views: EXACT_VIEWS });
      const people = 400;
      for (let i = 0; i < people; i++) await play(id, `10.0.${i >> 8}.${i & 255}`);
      const written = (await marks()).length;
      expect(written).toBeGreaterThan(15);
      expect(written).toBeLessThan(80);
      expect(await row()).toMatchObject({ views: written * 10 });
    });

    test("they go with the share, and are in the copy of someone's data", async () => {
      const { id } = await share();
      await play(id, "10.0.0.1");
      expect(await sharesOf("owner")).toMatchObject([
        { id, views: 1, viewsByDay: { "2027-01-10": 1 } },
      ]);
      await own("DELETE");
      expect(await db.select().from(shareDay)).toEqual([]);
    });
  });

  test("going public keeps the date, and changing it back doesn't move it", async () => {
    await send("name=Hop&audience=public");
    const [first] = await db.select().from(publicProject);
    expect(first!.publishedAt!.getTime()).toBeGreaterThan(Date.now() - 60_000);
    await send("name=Hop&audience=link");
    await send("name=Hop&audience=public");
    expect(await db.select().from(publicProject)).toEqual([first]);
  });
});

describe("the version someone reported", () => {
  const send = (id: string, body: object) =>
    visit(`${id}/report`, {
      method: "POST",
      body: JSON.stringify({ reason: "language", ...body }),
    });
  const staffSees = async () => (await json(await reports())).projects[0];
  beforeEach(() => {
    at.env.APPS_SECRET = "only-for-this-test";
  });

  test("stays for staff after its maker changes it, until they're done", async () => {
    const { id } = await share("rude");
    await send(id, { version: 1 });
    await share("clean");
    await share("cleaner");
    at.account = { ...OWNER, staff: true };
    const seen = await staffSees();
    expect(seen.version).toBe(3);
    expect(seen.reports[0]).toMatchObject({ version: 1, kept: true });
    const open = (query: string) => visit(`${id}/file?${query}`);
    expect(await (await open(`pass=${seen.pass}&version=1`)).text()).toBe("rude");
    expect(await (await open(`pass=${seen.pass}`)).text()).toBe("cleaner");
    // Only a staff pass opens it.
    expect(await (await open("version=1")).text()).toBe("cleaner");

    await reports({ id, action: "dismiss" });
    expect([...at.files.keys()].filter((key) => key.startsWith("reports/"))).toEqual([]);
  });

  test("is the one on the reporter's screen, when it changed meanwhile", async () => {
    const { id } = await share("rude");
    await share("clean");
    await send(id, { version: 1 });
    await send(id, { version: 99 });
    at.account = { ...OWNER, staff: true };
    const seen = await staffSees();
    const versions = seen.reports.map((r: { version: number }) => r.version).toSorted();
    expect(versions).toEqual([1, 2]);
    expect(await (await visit(`${id}/file?pass=${seen.pass}&version=1`)).text()).toBe("rude");
  });

  test("goes with the project when its maker stops sharing it", async () => {
    const { id } = await share("v1");
    await share("v2");
    await send(id, { version: 1 });
    await own("DELETE");
    expect([...at.files.keys()]).toEqual([]);
  });

  test("staff see which account reported it, and nobody can claim to be someone else", async () => {
    const { id } = await share();
    const about = await json(
      await visit(id, {
        headers: {
          "x-sprocket-apps-secret": "only-for-this-test",
          "x-sprocket-user": "ana",
        },
      }),
    );
    await send(id, { as: about.reporter });
    await send(id, { as: about.reporter.replace("ana", "ben") });
    await send(id, {});
    expect((await json(await visit(id))).reporter).toBeUndefined();
    at.account = { ...OWNER, staff: true };
    const who = (await staffSees()).reports.map((r: { reporterId: string | null }) => r.reporterId);
    expect(who.filter(Boolean)).toEqual(["ana"]);
  });
});

describe("free chat", () => {
  const typed = b.program({
    scripts: [
      b.onStart([
        b.ext("sprocket.networking", "sendMessage", {}, [
          b.text("chat"),
          b.prop("ChatInput", "value"),
        ]),
      ]),
    ],
  });
  const made = (chat: boolean) =>
    toFile(
      {
        ...oneScene({
          ...createNode("Container", "Main"),
          scripts: ["c"],
          children: [createNode("TextInput", "ChatInput")],
        }),
        files: [{ id: "c", name: "Chat", program: chat ? typed : b.program({}) }],
      },
      {},
    );

  test("is refused on share and on update, and what's shared stays as it was", async () => {
    const refused = await own("POST", made(true) as BodyInit);
    expect(refused.status).toBe(400);
    expect((await json(refused)).error).toContain("text that players type to other players");
    expect((await json(await own("GET"))).share).toBeNull();
    expect(at.files.size).toBe(0);

    expect((await own("POST", made(false) as BodyInit)).status).toBe(200);
    expect((await own("POST", made(true) as BodyInit)).status).toBe(400);
    expect((await json(await own("GET"))).share.version).toBe(1);
  });
});

test("a rude word in the project is refused, and what's shared stays as it was", async () => {
  const saying = (text: string) => {
    const sign = createNode("Label", "Sign");
    sign.props.text = text;
    return toFile(oneScene({ ...createNode("Container", "Main"), children: [sign] })) as BodyInit;
  };
  expect((await own("POST", saying("Welcome"))).status).toBe(200);
  const refused = await own("POST", saying("oh shit"));
  expect(refused.status).toBe(400);
  const answer = await json(refused);
  expect(answer.rude.name).toBe("Sign");
  expect(JSON.stringify(answer)).not.toContain("shit");
  expect((await json(await own("GET"))).share.version).toBe(1);
});

describe("matches", () => {
  const program = b.program({ scripts: [b.onStart([])] });
  const project = (server = true) =>
    toFile(
      {
        ...oneScene(createNode("Container", "Main")),
        files: [
          { id: "m", name: "Match", program, ...(server && { server: true as const }) },
          { id: "h", name: "Hud", program, autoload: true as const },
        ],
      },
      {},
    ) as Uint8Array<ArrayBuffer>;
  const lease = (id: string, secret = "s3cret") =>
    visit(`${id}/match`, { method: "POST", headers: { authorization: `Bearer ${secret}` } });

  test("the rooms server gets the shared version's server scripts, and nobody else does", async () => {
    at.env.MATCHES_SECRET = "s3cret";
    const { id } = await share(project());
    const answer = await json(await lease(id));
    expect(answer).toMatchObject({ version: 1, minutes: MATCHES.leaseMinutes });
    expect(readServerFiles(answer.files)?.map((f) => f.name)).toEqual(["Match"]);
    expect((await lease(id, "guess")).status).toBe(404);
    expect((await lease(id, "")).status).toBe(404);
    await share(project());
    expect((await json(await lease(id))).version).toBe(2);
  });

  test("there are none without server scripts, once it's not shared, or when they're off", async () => {
    at.env.MATCHES_SECRET = "s3cret";
    const { id } = await share(project());
    at.env.MATCHES_OFF = "true";
    expect((await lease(id)).status).toBe(503);
    delete at.env.MATCHES_OFF;
    await share(project(false));
    expect((await lease(id)).status).toBe(404);
    await share(project());
    await own("DELETE");
    expect((await lease(id)).status).toBe(404);
    expect(at.files.size).toBe(0);
  });

  describe("without See the blocks and code", () => {
    const SECRET = "the-boss-has-37-lives";
    const rules = b.program({ scripts: [b.onStart([b.do(b.text(SECRET))])] });
    const secret = () =>
      toFile(
        {
          ...oneScene(createNode("Container", "Main")),
          assets: [{ id: "a", name: "Hop.png", type: "image/png", size: 3 }],
          files: [
            {
              id: "m",
              name: "Match",
              program: rules,
              server: true,
              draft: { text: SECRET, base: SECRET },
            },
            {
              id: "h",
              name: "Hud",
              program: b.program({ scripts: [b.onStart([b.do(b.text("hello"))])] }),
              autoload: true,
            },
          ],
        },
        { a: new Uint8Array([1, 2, 3]) },
      );
    const PLAYER = { headers: { origin: "null" } };
    const everything = (bytes: ArrayBuffer) =>
      Object.values(unzipSync(new Uint8Array(bytes)))
        .map((data) => strFromU8(data))
        .join("\n");
    const change = (access: object) =>
      own("POST", new Blob([JSON.stringify(access)], { type: "application/json" }));
    const download = async (id: string) => (await visit(`${id}/file`, PLAYER)).arrayBuffer();

    test("a player's file has the server script's name and none of its code", async () => {
      at.env.MATCHES_SECRET = "s3cret";
      const { id } = await share(secret());
      expect(everything(await download(id))).toContain(SECRET);

      await change({ blocks: false });
      const served = await download(id);
      expect(everything(served)).not.toContain(SECRET);
      const { project: got, files } = fromFile(new Uint8Array(served), "Shared");
      expect(got.files?.map((f) => [f.name, !!f.server, f.program.scripts.length])).toEqual([
        ["Match", true, 0],
        ["Hud", false, 1],
      ]);
      expect(files.a).toEqual(new Uint8Array([1, 2, 3]));

      const { files: scripts } = await json(await lease(id));
      expect(scripts).toContain(SECRET);
      expect(readServerFiles(scripts)).toHaveLength(1);
    });

    test("the owner loses nothing, and turning it on shows the code again", async () => {
      const { id } = await share(secret());
      await change({ blocks: false });
      const { shareFile } = await import("../src/cloud/shares.ts");
      const kept = await shareFile("owner", id);
      expect(everything(await new Response(kept!.body).arrayBuffer())).toContain(SECRET);
      await change({ blocks: true });
      expect(everything(await download(id))).toContain(SECRET);
    });

    test("a new version keeps it out, and a file nobody can read isn't served", async () => {
      const { id } = await share(secret());
      await change({ blocks: false });
      await share(secret());
      expect(everything(await download(id))).not.toContain(SECRET);
      await share("not a project");
      const response = await visit(`${id}/file`, PLAYER);
      expect(response.status).toBe(422);
      expect(await response.text()).not.toContain("not a project");
    });

    test("a Timeline in the file goes too", async () => {
      const { project: whole } = fromFile(secret(), "Whole");
      const { id } = await share(
        toFile({ ...whole, files: [] }, {}, [{ time: 1, label: "Before", project: whole }]),
      );
      await change({ blocks: false });
      expect(everything(await download(id))).not.toContain(SECRET);
    });
  });

  test("a month runs out, for one project first", async () => {
    at.env.MATCHES_SECRET = "s3cret";
    at.env.MATCHES_HOURS = "4";
    const { id } = await share(project());
    const answers = [];
    for (let i = 0; i < 7; i++) answers.push((await lease(id)).status);
    expect(answers).toEqual([200, 200, 200, 200, 200, 200, 429]);
  });
});

test("a waiting name is private to its owner", async () => {
  const calls: unknown[] = [];
  const ok = at.check;
  at.check = (body) => {
    calls.push(body);
    return Response.json({ status: "waiting" });
  };
  const made = await share();
  expect(made).toMatchObject({ name: "Shared project", waitingName: "My Game" });
  expect(await (await visit(made.id)).text()).not.toContain("My Game");
  await share("v2");
  const name = (approved: boolean) =>
    serveShared(
      new Request("http://studio.test/api/shared/name", {
        method: "POST",
        headers: { "x-sprocket-apps-secret": at.env.APPS_SECRET as string },
        body: JSON.stringify({ id: made.id, text: "My Game", approved }),
      }),
      "name",
    );
  expect((await name(true)).status).toBe(404);
  at.env.APPS_SECRET = "s";
  expect(await json(await name(false))).toEqual({ status: "done" });
  expect((await json(await own("GET"))).share).toMatchObject({
    name: "Shared project",
    nameRefused: true,
  });
  await share("v3");
  expect(await json(await name(true))).toEqual({ status: "done" });
  expect(await (await visit(made.id)).text()).toContain("My Game");
  calls.length = 0;
  await share("v4");
  expect(calls).toEqual([]);
  await own("DELETE");
  at.check = ok;
});

describe("comments and what the site keeps", () => {
  const SECRET = "apps-secret-for-tests";
  const ask = (path: string, init: RequestInit = {}, secret = SECRET) =>
    visit(path, { ...init, headers: { "x-sprocket-apps-secret": secret } });
  const change = async (body: unknown) =>
    json(
      await serveOwnShare(
        new Request("http://studio.test/x", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        }),
        PROJECT,
      ),
    );

  beforeEach(() => void (at.env.APPS_SECRET = SECRET));

  test("comments are on until the owner turns them off, and a new version keeps that", async () => {
    const { id, comments } = await share();
    expect(comments).toBe(true);
    expect(await json(await ask(`share/${id}`))).toEqual({ userId: "owner", comments: true });
    expect((await change({ comments: false })).share).toMatchObject({
      comments: false,
      version: 1,
    });
    expect((await change({ listed: false })).share.comments).toBe(false);
    expect((await share("v2")).comments).toBe(false);
    expect(await json(await ask(`share/${id}`))).toEqual({ userId: "owner", comments: false });
  });

  test("a new share can start with them off", async () => {
    const request = new Request("http://studio.test/x?name=Hop&comments=false", {
      method: "POST",
      body: "v1",
    });
    expect((await json(await serveOwnShare(request, PROJECT))).share.comments).toBe(false);
  });

  test("the dialog hears when an account can't have them", async () => {
    expect((await json(await own("GET"))).comments).toBe(true);
    at.account = { ...OWNER, comments: false };
    expect((await json(await own("GET"))).comments).toBe(false);
  });

  test("only the site can ask, and only about one that is open", async () => {
    const { id } = await share();
    const ids = { method: "POST", body: JSON.stringify({ ids: [id] }) };
    expect((await ask(`share/${id}`, {}, "wrong")).status).toBe(404);
    expect((await ask("ended", ids, "wrong")).status).toBe(404);
    expect((await ask(`share/${id}/more`)).status).toBe(404);
    at.account = { ...OWNER, staff: true };
    await reports({ id, action: "remove" });
    expect((await ask(`share/${id}`)).status).toBe(404);
    // Taken down isn't ended: staff can restore it.
    expect(await json(await ask("ended", ids))).toEqual({ ended: [] });
    expect(at.ended).toEqual([]);
  });

  test("ending a share tells the site, which never holds it up", async () => {
    const { id } = await share();
    at.answersEnd = () => new Promise(() => {});
    expect((await own("DELETE")).status).toBe(200);
    expect((await visit(id)).status).toBe(404);
    expect(at.ended).toEqual([id]);
    at.answersEnd = async () => null;
    vi.spyOn(console, "error").mockImplementation(() => {});
    const second = await share();
    await deleteShares("owner");
    await Promise.all(at.later.slice(1));
    vi.restoreAllMocks();
    expect(at.ended).toEqual([id, second.id]);
    const body = JSON.stringify({ ids: [id, second.id] });
    expect(await json(await ask("ended", { method: "POST", body }))).toEqual({
      ended: [id, second.id],
    });
    for (const bad of [null, {}, { ids: "x" }, { ids: [1] }, { ids: Array(51).fill("x") }])
      expect((await ask("ended", { method: "POST", body: JSON.stringify(bad) })).status).toBe(400);
  });
});

describe("the tagline and the license", () => {
  const change = async (body: object) => {
    const request = new Request(`http://studio.test/api/x/sprocket.cloud/shares/${PROJECT}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const response = await serveOwnShare(request, PROJECT);
    return { status: response.status, ...(await json(response)) };
  };
  const seen = async (id: string) => json(await visit(id));
  let ok: typeof at.check;
  beforeEach(() => {
    ok = at.check;
    return () => void (at.check = ok);
  });

  test("someone who doesn't choose keeps all rights, and an update keeps what they chose", async () => {
    const { id } = await share();
    expect(await seen(id)).toMatchObject({ tagline: "", license: "reserved" });
    expect((await change({ license: "cc-by", tagline: " Jump  high " })).share).toMatchObject({
      license: "cc-by",
      tagline: "Jump high",
    });
    await share("v2");
    expect(await seen(id)).toMatchObject({ tagline: "Jump high", license: "cc-by" });
    await change({ license: "free for all" });
    expect((await seen(id)).license).toBe("cc-by");
    await change({ tagline: "" });
    expect((await seen(id)).tagline).toBe("");
  });

  test("they can come with the first share", async () => {
    const query = "name=Game&tagline=Jump&license=mit";
    const made = await json(await serveOwnShare(ownRequest(query, PROJECT, "v1"), PROJECT));
    expect(await seen(made.share.id)).toMatchObject({ tagline: "Jump", license: "mit" });
  });

  test("a tagline with a rude word or contact details is refused, and changes nothing", async () => {
    const { id } = await share();
    await change({ tagline: "Fine" });
    for (const tagline of ["what the fuck", "Write to me@mail.com"]) {
      expect((await change({ tagline, license: "cc0" })).status).toBe(400);
      const query = new URLSearchParams({ name: "Game", tagline }).toString();
      expect((await serveOwnShare(ownRequest(query, PROJECT, "v2"), PROJECT)).status).toBe(400);
    }
    expect(await seen(id)).toMatchObject({ tagline: "Fine", license: "reserved", version: 1 });
  });

  test("a tagline that waits is private to its owner until it's allowed", async () => {
    const { id } = await share();
    await change({ tagline: "Old" });
    const asked: Record<string, unknown>[] = [];
    at.check = (body) => {
      asked.push(body);
      return Response.json({ status: "waiting" });
    };
    const { share: mine } = await change({ tagline: "New" });
    expect(mine).toMatchObject({ tagline: "Old", waitingTagline: "New" });
    expect(await (await visit(id)).text()).not.toContain("New");
    expect(asked).toEqual([{ kind: "tagline", targetId: id, userId: "owner", text: "New" }]);
    at.env.APPS_SECRET = "s";
    const answer = (approved: boolean, secret = "s") =>
      serveShared(
        new Request("http://studio.test/api/shared/name", {
          method: "POST",
          headers: { "x-sprocket-apps-secret": secret },
          body: JSON.stringify({ kind: "tagline", id, text: "New", approved }),
        }),
        "name",
      );
    expect((await answer(true, "x")).status).toBe(404);
    expect(await json(await answer(false))).toEqual({ status: "done" });
    expect((await json(await own("GET"))).share).toMatchObject({ taglineRefused: true });
    expect((await seen(id)).tagline).toBe("Old");
    await change({ tagline: "New" });
    expect(await json(await answer(true))).toEqual({ status: "done" });
    expect((await seen(id)).tagline).toBe("New");
    // Going back to nothing takes a waiting one off staff's list.
    await change({ tagline: "Later" });
    asked.length = 0;
    await change({ tagline: "" });
    expect(asked).toEqual([{ kind: "tagline", targetId: id }]);
  });
});
