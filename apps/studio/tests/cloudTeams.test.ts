import type { TrashedProject, TeamWithProjects } from "@sprocket/course";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { cloudLoose, cloudProject, cloudTrash, cloudValue, sharedProject } from "../db/schema.ts";
import { memoryD1 } from "./d1.ts";

interface Team {
  id: string;
  name: string;
  owner: string;
  people: string[];
  projects: number | null;
  /** For one that belongs to an organization, whose ID is the owner's: who manages it. */
  managers?: string[];
}

const at = vi.hoisted(() => ({
  user: "ana" as string | null,
  teams: [] as Team[],
  /** Each person's plan, in MB. */
  storage: {} as Record<string, number>,
  files: new Map<string, ArrayBuffer>(),
  d1: undefined as unknown,
  siteDown: false,
  /** Runs while a file is being stored. */
  during: undefined as (() => Promise<unknown>) | undefined,
}));

vi.mock("cloudflare:workers", () => ({ env: {}, waitUntil: () => {} }));
vi.mock("void/storage", () => ({
  storage: {
    get: async (key: string) => {
      const bytes = at.files.get(key);
      return bytes ? { body: new Uint8Array(bytes) } : null;
    },
    put: async (key: string, bytes: ArrayBuffer) => {
      const during = at.during;
      at.during = undefined;
      await during?.();
      at.files.set(key, bytes);
    },
    delete: async (keys: string | string[]) => {
      for (const key of [keys].flat()) at.files.delete(key);
    },
    list: async ({ prefix }: { prefix: string }) => ({
      objects: [...at.files.keys()].filter((key) => key.startsWith(prefix)).map((key) => ({ key })),
      truncated: false,
    }),
  },
}));
vi.mock("../src/account/session.ts", () => {
  const planOf = (id: string) => ({
    id: "free",
    name: "Free",
    limits: { storageMb: at.storage[id] ?? 100 },
  });
  return {
    signedIn: async () => at.user && { userId: at.user, plan: planOf(at.user) },
    siteAccount: async () => ({
      user: at.user && { id: at.user, username: at.user },
      plan: "free",
      sharing: true,
    }),
  };
});
// As the site's `/api/teams` answers, about the person that the studio's server names.
vi.mock("../src/cloud/askSite.ts", () => ({
  askSite: async (path: string, { userId, teamId }: { userId: string; teamId?: string }) => {
    if (path === "/api/text-check") return Response.json({ status: "approved" });
    if (path !== "/api/teams") return Response.json({ ok: true });
    if (at.siteDown) return null;
    const mine = at.teams
      .filter((team) => team.people.includes(userId))
      .map(({ id, name, owner, projects, managers }) => ({
        id,
        name,
        owner,
        ownerId: owner,
        projects,
        storageMb: at.storage[owner] ?? 100,
        ...(managers && { organization: true, manage: managers.includes(userId) }),
      }));
    return Response.json(
      teamId ? { team: mine.find(({ id }) => id === teamId) ?? null } : { teams: mine },
    );
  },
}));
vi.mock("void/db", async (actual) => {
  const real = await actual<typeof import("void/db")>();
  const db = new Proxy({}, { get: (_, key) => Reflect.get(real.createDb(at.d1 as never), key) });
  return { ...real, db };
});

const { db, eq } = await import("void/db");
const { storage } = await import("void/storage");
const { serveExtension } = await import("../src/extensions/serve.ts");
const { serveShared } = await import("../src/cloud/shares.ts");
const { forgetAccount } = await import("../src/account/forget.ts");
const { runSteps, studioCleanup } = await import("../src/cleanup.ts");
const { cloudUsage, keptInCloud } = await import("../src/account/plan.ts");

const MB = 1024 * 1024;
const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2027, 0, 2);
const project = (n: number) => `${String(n).repeat(8)}-1111-4111-8111-111111111111`;
const P = project(1);
const T = "aaaaaaaa-1111-4111-8111-111111111111";
const T2 = "bbbbbbbb-1111-4111-8111-111111111111";

const call = async (
  user: string | null,
  method: string,
  path: string,
  body?: BodyInit,
  headers?: HeadersInit,
) => {
  at.user = user;
  const [name = ""] = path.split("?");
  return serveExtension(
    new Request(`http://studio.test/api/x/sprocket.cloud/${path}`, { method, body, headers }),
    "sprocket.cloud",
    name,
  );
};
const json = (response: Response) => response.json() as Promise<any>;
/** Saves in a team or, with none, in someone's own space, and gives the answer with its status. */
const save = async (
  user: string,
  team: string | null,
  id: string,
  body: BodyInit = "v1",
  query = "",
) => {
  const response = await call(
    user,
    "POST",
    `${team ? `teams/${team}/` : ""}projects/${id}?name=Game${query}`,
    body,
  );
  return { status: response.status, ...(await json(response)) };
};
const open = async (user: string | null, team: string | null, id: string) => {
  const response = await call(user, "GET", `${team ? `teams/${team}/` : ""}projects/${id}`);
  return response.status === 200 ? response.text() : response.status;
};
const remove = (user: string, team: string | null, id: string) =>
  call(user, "DELETE", `${team ? `teams/${team}/` : ""}projects/${id}`);
const trash = async (user: string): Promise<TrashedProject[]> =>
  (await json(await call(user, "GET", "trash"))).items;
const teamsOf = async (user: string): Promise<TeamWithProjects[]> =>
  (await json(await call(user, "GET", "teams"))).teams;
const mb = (n: number) => new Uint8Array(n * MB);
const daily = (now: number) => runSteps(studioCleanup(db, now, storage));
const secret = { "x-sprocket-apps-secret": "sprocket-development-apps-secret" };
const fromSite = async (method: string, team: string, body?: object) =>
  serveShared(
    new Request(`http://studio.test/api/shared/team/${team}`, {
      method,
      headers: secret,
      body: body && JSON.stringify(body),
    }),
    `team/${team}`,
  );

let team: Team;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  vi.spyOn(console, "log").mockImplementation(() => {});
  at.d1 = memoryD1();
  at.files.clear();
  at.storage = {};
  at.siteDown = false;
  at.during = undefined;
  team = { id: T, name: "Team", owner: "ana", people: ["ana", "ben"], projects: 5 };
  at.teams = [team];
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("who can use a team's projects", () => {
  test("its people can open, save, and add, and nobody else can do anything", async () => {
    const first = await save("ben", T, P);
    expect(first.status).toBe(200);
    expect(await open("ana", T, P)).toBe("v1");
    expect((await save("ana", T, P, "v2", `&base=${first.updatedAt}`)).status).toBe(200);
    expect(await open("ben", T, P)).toBe("v2");
    expect(await teamsOf("ben")).toMatchObject([
      { id: T, mine: false, projects: [{ id: P, name: "Game", manage: true }] },
    ]);

    const { updatedAt } = (await db.select().from(cloudProject))[0]!;
    expect(await open("eve", T, P)).toBe(403);
    expect(await save("eve", T, P, "bad", `&base=${updatedAt.getTime()}`)).toMatchObject({
      status: 403,
      problem: "left",
    });
    expect((await save("eve", T, project(2))).status).toBe(403);
    expect((await remove("eve", T, P)).status).toBe(403);
    expect((await call("eve", "POST", `move/${P}?from=${T}`)).status).toBe(403);
    expect(await teamsOf("eve")).toEqual([]);
    expect(await open(null, T, P)).toBe(401);
    expect((await call(null, "GET", "teams")).status).toBe(401);
    expect((await call(null, "GET", "trash")).status).toBe(401);
    expect(await open("ana", T, P)).toBe("v2");
  });

  test("a team's ID in place of an account's opens nothing", async () => {
    await save("ben", T, P);
    // Someone's own projects are looked up by their session, never by what the request names.
    expect(await open("eve", null, P)).toBe(404);
    expect(await open("ana", null, P)).toBe(404);
    expect(await open("ana", "ana", P)).toBe(403);
    expect(await open("ana", "../projects", P)).toBe(404);
    const other = await call("eve", "GET", `teams/${T}/projects/${P}`, undefined, {
      "x-sprocket-user": "ana",
    });
    expect(other.status).toBe(403);
  });

  test("another website can't use someone's session", async () => {
    const elsewhere = { origin: "https://evil.test" };
    for (const [method, path] of [
      ["POST", `teams/${T}/projects/${P}?name=x`],
      ["DELETE", `teams/${T}/projects/${P}`],
      ["POST", `move/${P}?to=${T}`],
      ["POST", "storage"],
      ["DELETE", `trash/${"0".repeat(32)}`],
    ] as const)
      expect(
        (await call("ana", method, path, method === "POST" ? "x" : undefined, elsewhere)).status,
      ).toBe(403);
  });

  test("someone removed can't open or save, also when it happens during an upload", async () => {
    const { updatedAt } = await save("ben", T, P);
    const body = new ReadableStream({
      pull(controller) {
        // Removed while the file is still arriving.
        team.people = ["ana"];
        controller.enqueue(new TextEncoder().encode("late"));
        controller.close();
      },
    });
    at.user = "ben";
    const late = await serveExtension(
      new Request(
        `http://studio.test/api/x/sprocket.cloud/teams/${T}/projects/${P}?base=${updatedAt}`,
        { method: "POST", body, duplex: "half" } as RequestInit,
      ),
      "sprocket.cloud",
      `teams/${T}/projects/${P}`,
    );
    expect(late.status).toBe(403);
    expect(await open("ben", T, P)).toBe(403);
    expect(await trash("ben")).toEqual([]);
    expect(await open("ana", T, P)).toBe("v1");
  });

  test("nothing opens when the site doesn't answer, and their own projects still do", async () => {
    await save("ana", T, P);
    await save("ana", null, project(2), "mine");
    at.siteDown = true;
    expect(await open("ana", T, P)).toBe(503);
    expect((await save("ana", T, P)).status).toBe(503);
    expect((await call("ana", "GET", "teams")).status).toBe(503);
    expect(await open("ana", null, project(2))).toBe("mine");
  });

  test("only the owner and who added it can delete it or move it out", async () => {
    team.people.push("cat");
    await save("ben", T, P);
    expect((await remove("cat", T, P)).status).toBe(403);
    expect((await call("cat", "POST", `move/${P}?from=${T}`)).status).toBe(403);
    expect((await teamsOf("cat"))[0]!.projects[0]!.manage).toBe(false);
    expect(await open("cat", T, P)).toBe("v1");
    expect((await remove("ana", T, P)).status).toBe(200);
    expect(await trash("cat")).toEqual([]);
    expect(await trash("ben")).toHaveLength(1);
    const [item] = await trash("ana");
    expect(item).toMatchObject({ name: "Game", team: { id: T, name: "Team" } });
    expect((await call("cat", "POST", `trash/${item!.id}`)).status).toBe(404);
    expect((await call("cat", "DELETE", `trash/${item!.id}`)).status).toBe(404);
    expect((await call("eve", "DELETE", `trash/${item!.id}`)).status).toBe(404);
  });

  test("only the site's server can change a team here", async () => {
    await save("ben", T, P);
    const asked = await serveShared(
      new Request(`http://studio.test/api/shared/team/${T}`, { method: "DELETE" }),
      `team/${T}`,
    );
    expect(asked.status).toBe(404);
    expect(await open("ana", T, P)).toBe("v1");
  });
});

describe("two people saving", () => {
  test("a save from an older version is refused, and changes nothing", async () => {
    const { updatedAt } = await save("ana", T, P);
    vi.setSystemTime(NOW + 1000);
    expect((await save("ben", T, P, "ben's", `&base=${updatedAt}`)).status).toBe(200);
    expect(await save("ana", T, P, "ana's", `&base=${updatedAt}`)).toMatchObject({
      status: 409,
      problem: "changed",
    });
    expect((await save("ana", T, P, "no version")).status).toBe(409);
    expect(await open("ana", T, P)).toBe("ben's");
  });

  test("of two at the same moment, one wins and the other hears about it", async () => {
    const { updatedAt } = await save("ana", T, P);
    at.during = () => save("ben", T, P, "ben's", `&base=${updatedAt}`);
    expect(await save("ana", T, P, "ana's", `&base=${updatedAt}`)).toMatchObject({
      status: 409,
      problem: "changed",
    });
    expect(await open("ana", T, P)).toBe("ben's");
    expect(at.files.size).toBe(1);
    expect(await db.select().from(cloudLoose)).toEqual([]);
  });

  test("a save doesn't bring back a project that someone deleted", async () => {
    const { updatedAt } = await save("ben", T, P);
    at.during = () => remove("ana", T, P);
    expect((await save("ben", T, P, "v2", `&base=${updatedAt}`)).status).toBe(409);
    expect(await save("ben", T, P, "v2", `&base=${updatedAt}`)).toMatchObject({
      status: 410,
      problem: "gone",
    });
    // What was deleted can still be restored whole.
    const [item] = await trash("ana");
    await call("ana", "POST", `trash/${item!.id}`);
    expect(await open("ana", T, P)).toBe("v1");
  });
});

describe("limits", () => {
  test("a team's projects use its owner's storage, whoever uploads them", async () => {
    await save("ben", T, P, mb(3));
    expect(await cloudUsage("ana")).toMatchObject({ own: 0, teams: 3 * MB, bytes: 3 * MB });
    expect(await cloudUsage("ben")).toMatchObject({ bytes: 0 });
    at.storage.ana = 4;
    expect((await save("ben", T, project(2), mb(2))).error).toBe(
      "The team's owner doesn't have room in Sprocket Cloud for this project.",
    );
    expect((await save("ana", T, project(2), mb(2))).error).toContain("The Free plan has 4 MB");
    expect((await save("ana", null, project(2), mb(2))).status).toBe(403);
    expect((await save("ben", null, project(2), mb(2))).status).toBe(200);
  });

  test("two uploads at once can't both take the last room", async () => {
    at.storage.ana = 5;
    let second: { status: number } | undefined;
    at.during = async () => void (second = await save("ana", null, project(2), mb(3)));
    expect((await save("ben", T, P, mb(3))).status).toBe(403);
    expect(second?.status).toBe(200);
    expect((await cloudUsage("ana")).bytes).toBe(3 * MB);
    expect(at.files.size).toBe(1);
  });

  test("two updates at once can't both grow into the last room", async () => {
    at.storage.ana = 5;
    const a = await save("ben", T, P, mb(1));
    const b = await save("ben", T, project(2), mb(1));
    at.during = () => save("ben", T, project(2), mb(4), `&base=${b.updatedAt}`);
    expect((await save("ben", T, P, mb(4), `&base=${a.updatedAt}`)).status).toBe(403);
    expect((await cloudUsage("ana")).bytes).toBe(5 * MB);
  });

  test("a team has as many projects as its owner's plan allows, also with two at once", async () => {
    for (let n = 1; n <= 4; n++) expect((await save("ben", T, project(n))).status).toBe(200);
    at.during = () => save("ana", T, project(6));
    expect((await save("ben", T, project(5))).error).toContain("A team can have 5 projects");
    expect((await teamsOf("ana"))[0]!.projects).toHaveLength(5);
    expect((await save("ana", null, project(7))).status).toBe(200);
    expect((await call("ana", "POST", `move/${project(7)}?to=${T}`)).status).toBe(403);
    team.projects = null;
    expect((await save("ben", T, project(5))).status).toBe(200);
    // The owner stopped paying: what's there stays and can be saved, and nothing more goes in.
    team.projects = 5;
    const [row] = await db.select().from(cloudProject).where(eq(cloudProject.projectId, P));
    expect((await save("ben", T, P, "v2", `&base=${row!.updatedAt.getTime()}`)).status).toBe(200);
    expect((await save("ben", T, project(8))).status).toBe(403);
    expect((await teamsOf("ana"))[0]!.projects).toHaveLength(6);
  });
});

describe("storage reserved for a team", () => {
  const reserve = async (user: string, reserveMb: unknown, of = T) => {
    const response = await call(user, "POST", `storage?team=${of}`, JSON.stringify({ reserveMb }));
    return { status: response.status, ...(await json(response)) };
  };

  test("the team stays inside it, and nothing else can use it", async () => {
    at.storage.ana = 10;
    expect(await reserve("ana", 3)).toMatchObject({ used: 0, reserve: 3 * MB });
    expect((await save("ben", T, P, mb(4))).error).toBe(
      "The team has 3 MB in Sprocket Cloud, and this project doesn't fit.",
    );
    const { updatedAt } = await save("ben", T, P, mb(3));
    expect((await save("ben", T, P, mb(4), `&base=${updatedAt}`)).status).toBe(403);
    expect((await save("ana", null, project(2), mb(8))).error).toContain(
      "has 10 MB in Sprocket Cloud, 3 MB of it is reserved for teams",
    );
    expect((await save("ana", null, project(2), mb(7))).status).toBe(200);
    expect((await reserve("ana", null)).reserve).toBeNull();
  });

  test("only what's free can be reserved, and never less than the team uses", async () => {
    at.storage.ana = 10;
    await save("ben", T, P, mb(4));
    await save("ana", null, project(2), mb(3));
    expect(await reserve("ana", 3)).toMatchObject({
      status: 409,
      error: "The team already uses 4 MB.",
    });
    expect(await reserve("ana", 8)).toMatchObject({
      status: 409,
      error: "You have 7 MB left to reserve.",
    });
    expect((await call("ana", "GET", "storage").then(json)).reserves).toEqual([]);
    expect((await reserve("ana", 7)).status).toBe(200);
    expect((await reserve("ana", 4)).status).toBe(200);
    expect((await call("ana", "GET", "storage").then(json)).reserves).toEqual([
      { team: T, bytes: 4 * MB, used: 4 * MB },
    ]);
    for (const bad of [-1, 0, 5.5, "50", undefined])
      expect((await reserve("ana", bad)).status).toBe(400);
  });

  test("only the owner sets it, and everyone in the team sees it", async () => {
    await reserve("ana", 2);
    expect((await reserve("ben", 1)).status).toBe(403);
    expect(await call("ben", "GET", `storage?team=${T}`).then(json)).toEqual({
      used: 0,
      trash: 0,
      reserve: 2 * MB,
    });
    expect((await reserve("ana", 1, T2)).status).toBe(403);
  });

  test("a smaller plan still limits a team with a bigger reserve", async () => {
    at.storage.ana = 10;
    await reserve("ana", 8);
    at.storage.ana = 2;
    expect((await save("ben", T, P, mb(3))).status).toBe(403);
    expect((await save("ben", T, P, mb(2))).status).toBe(200);
  });

  test("it ends with the team, and when someone else owns it", async () => {
    at.storage.ana = 10;
    await reserve("ana", 5);
    await save("ben", T, P, mb(1));
    expect((await fromSite("POST", T, { owner: "ben", storageMb: 10 }).then(json)).ok).toBe(true);
    expect((await cloudUsage("ana")).reserves).toEqual([]);
    expect((await cloudUsage("ben")).reserves).toEqual([]);
  });

  test("moving a project to a team needs room there", async () => {
    at.storage.ana = 10;
    await save("ana", null, P, mb(4));
    await reserve("ana", 3);
    expect((await call("ana", "POST", `move/${P}?to=${T}`)).status).toBe(403);
    await reserve("ana", 4);
    expect((await call("ana", "POST", `move/${P}?to=${T}`)).status).toBe(200);
    expect(await cloudUsage("ana")).toMatchObject({ own: 0, teams: 4 * MB });
  });
});

describe("moving", () => {
  test("a project goes to a team and back with its file and version", async () => {
    const { updatedAt } = await save("ben", null, P);
    expect((await call("ben", "POST", `move/${P}?to=${T}`)).status).toBe(200);
    expect(await open("ben", null, P)).toBe(404);
    expect(await open("ana", T, P)).toBe("v1");
    // A device that has it at the old place is told where it went.
    expect(await save("ben", null, P, "v2", `&base=${updatedAt}`)).toMatchObject({
      status: 410,
      moved: { team: T },
    });
    expect((await save("ben", T, P, "v2", `&base=${updatedAt}`)).status).toBe(200);
    expect((await call("ben", "POST", `move/${P}?from=${T}`)).status).toBe(200);
    expect(await open("ben", null, P)).toBe("v2");
    expect(await open("ana", T, P)).toBe(404);
  });

  test("it isn't moved over another one, or to a team they aren't in", async () => {
    at.teams.push({ id: T2, name: "Other", owner: "cat", people: ["cat"], projects: 5 });
    await save("ben", null, P, "mine");
    await save("ana", T, P, "theirs");
    expect((await call("ben", "POST", `move/${P}?to=${T}`)).status).toBe(409);
    expect((await call("ben", "POST", `move/${P}?to=${T2}`)).status).toBe(403);
    expect(await open("ben", null, P)).toBe("mine");
    expect(await open("ben", T, P)).toBe("theirs");
  });
});

describe("the trash", () => {
  test("a project keeps its type there and back, and its delete says how to undo it", async () => {
    await call("ana", "POST", `projects/${P}?name=Hop&type=game`, "v1");
    expect((await keptInCloud("ana")).projects).toMatchObject([{ id: P, type: "game", bytes: 2 }]);
    const { trash: id } = await json(await call("ana", "DELETE", `projects/${P}`));
    expect(await trash("ana")).toMatchObject([{ id, type: "game" }]);
    await call("ana", "POST", `trash/${id}`);
    const [back] = (await keptInCloud("ana")).projects;
    expect(back).toMatchObject({ id: P, type: "game" });
    // An older studio doesn't send it, and one that isn't real isn't kept.
    await call("ana", "POST", `projects/${P}?name=Hop&base=${back!.updatedAt}`, "v2");
    expect((await keptInCloud("ana")).projects[0]!.type).toBe("game");
    await call("ana", "POST", `projects/${project(2)}?name=Old&type=virus`, "v1");
    expect((await keptInCloud("ana")).projects.find((p) => p.id !== P)!.type).toBeNull();
  });

  const value = {
    userId: "ana",
    projectId: P,
    key: "$cloud:x",
    value: "1",
    updatedAt: new Date(1),
  };

  test("a deleted project counts toward storage until it's deleted for good", async () => {
    at.storage.ana = 5;
    await db.insert(cloudValue).values(value);
    await save("ana", null, P, mb(4));
    await remove("ana", null, P);
    expect(await open("ana", null, P)).toBe(404);
    expect(await cloudUsage("ana")).toMatchObject({ projects: 0, own: 4 * MB, trash: 4 * MB });
    expect((await save("ana", null, project(2), mb(2))).error).toContain("Your trash uses 4 MB");
    const [item] = await trash("ana");
    expect(item!.until - item!.deletedAt).toBe(30 * DAY);
    expect(await db.select().from(cloudValue)).toHaveLength(1);
    expect((await call("ana", "DELETE", `trash/${item!.id}`)).status).toBe(200);
    expect(at.files.size).toBe(0);
    expect(await db.select().from(cloudValue)).toEqual([]);
    expect((await save("ana", null, project(2), mb(2))).status).toBe(200);
  });

  test("restoring works when the project's ID and name are in use again", async () => {
    await save("ana", null, P, "first");
    await remove("ana", null, P);
    await save("ana", null, P, "second");
    await remove("ana", null, P);
    await save("ana", null, P, "third");
    expect(at.files.size).toBe(3);
    const items = await trash("ana");
    expect(items).toHaveLength(2);
    const ids = [];
    for (const { id } of items)
      ids.push((await json(await call("ana", "POST", `trash/${id}`))).id as string);
    expect(new Set([P, ...ids]).size).toBe(3);
    expect(await open("ana", null, P)).toBe("third");
    const restored = await Promise.all(ids.map((id) => open("ana", null, id)));
    expect(new Set(restored)).toEqual(new Set(["first", "second"]));
    const names = (await db.select().from(cloudProject)).map((row) => row.name).toSorted();
    expect(names).toEqual(["Game", "Game (restored 2)", "Game (restored)"]);
    expect(await trash("ana")).toEqual([]);
  });

  test("restoring to a full team is refused, and the project stays in the trash", async () => {
    team.projects = 1;
    await save("ben", T, P);
    await remove("ben", T, P);
    await save("ben", T, project(2));
    const [item] = await trash("ben");
    expect((await call("ben", "POST", `trash/${item!.id}`)).status).toBe(403);
    expect(await trash("ben")).toHaveLength(1);
    team.projects = 2;
    expect(await json(await call("ben", "POST", `trash/${item!.id}`))).toMatchObject({
      id: P,
      team: T,
    });
    expect(await open("ana", T, P)).toBe("v1");
  });

  test("after 30 days the daily job deletes the file and the row, and not before", async () => {
    await db.insert(cloudValue).values(value);
    await save("ana", null, P);
    await save("ben", T, project(2));
    await save("ana", null, project(3), "kept");
    await remove("ana", null, P);
    await remove("ben", T, project(2));
    await daily(NOW + 30 * DAY - 1000);
    expect(await db.select().from(cloudTrash)).toHaveLength(2);
    expect((await daily(NOW + 30 * DAY + 1000)).trash).toBe(2);
    expect(await db.select().from(cloudTrash)).toEqual([]);
    expect(await db.select().from(cloudValue)).toEqual([]);
    expect(await db.select().from(cloudLoose)).toEqual([]);
    expect([...at.files.values()].map((f) => new TextDecoder().decode(f))).toEqual(["kept"]);
  });

  test("the job takes many at a time", async () => {
    const deletedAt = new Date(NOW - 31 * DAY);
    for (let n = 0; n < 60; n++)
      await db.insert(cloudTrash).values({
        id: String(n).padStart(32, "0"),
        userId: "ana",
        projectId: String(n),
        name: "Old",
        size: 1,
        updatedAt: deletedAt,
        deletedAt,
        file: `f${n}`,
      });
    expect((await daily(NOW)).trash).toBe(60);
  });

  test("the values of a variable stay when a copy still uses them", async () => {
    await db.insert(cloudValue).values(value);
    await save("ana", null, P);
    await remove("ana", null, P);
    await save("ana", null, P, "again");
    await daily(NOW + 31 * DAY);
    expect(await db.select().from(cloudValue)).toHaveLength(1);
    await remove("ana", null, P);
    await db.update(cloudValue).set({ updatedAt: new Date(NOW + DAY) });
    await daily(NOW + 31 * DAY);
    expect(await db.select().from(cloudTrash)).toEqual([]);
    expect(await db.select().from(cloudValue)).toHaveLength(1);
  });

  test("files that a stopped save left behind go, and used ones don't", async () => {
    await save("ana", null, P);
    const used = (await db.select().from(cloudProject))[0]!.file!;
    at.files.set("cloud/left.sprocket", new ArrayBuffer(1));
    await db
      .insert(cloudLoose)
      .values([used, "cloud/left.sprocket"].map((file) => ({ file, createdAt: new Date(NOW) })));
    await daily(NOW + DAY - 1000);
    expect(at.files.size).toBe(2);
    await daily(NOW + DAY + 1000);
    expect([...at.files.keys()]).toEqual([used]);
    expect(await db.select().from(cloudLoose)).toEqual([]);
  });
});

describe("shared projects", () => {
  const share = (user: string, query = "") =>
    call(user, "POST", `shares/${P}?name=Game${query}`, "shared").then(json);
  const shares = async () =>
    (await db.select().from(sharedProject)).map((row) => row.userId).toSorted();

  test("putting a project in the trash ends its link, and restoring doesn't bring it back", async () => {
    await save("ana", null, P);
    const { id } = (await share("ana")).share;
    const visit = () => serveShared(new Request(`http://studio.test/api/shared/${id}`), id);
    expect((await visit()).status).toBe(200);
    await remove("ana", null, P);
    expect((await visit()).status).toBe(404);
    const [item] = await trash("ana");
    await call("ana", "POST", `trash/${item!.id}`);
    expect((await visit()).status).toBe(404);
    expect(at.files.size).toBe(1);
  });

  test("deleting a team's project ends the links that anyone made of it", async () => {
    await save("ben", T, P);
    await share("ana", `&team=${T}`);
    await share("ben", `&team=${T}`);
    // Someone else's project that happens to have the same ID.
    await share("eve");
    expect((await call("eve", "POST", `shares/${P}?name=x&team=${T}`, "x")).status).toBe(403);
    await remove("ben", T, P);
    expect(await shares()).toEqual(["eve"]);
  });

  test("someone who was removed doesn't keep a link to the team's project", async () => {
    await save("ben", T, P);
    await share("ana", `&team=${T}`);
    await share("ben", `&team=${T}`);
    team.people = ["ana"];
    await fromSite("POST", T, { removed: "ben" });
    expect(await shares()).toEqual(["ana"]);
  });

  test("a link goes with its project to a team, and stays the mover's on the way back", async () => {
    await save("ben", null, P);
    await share("ben");
    await call("ben", "POST", `move/${P}?to=${T}`);
    await share("ana", `&team=${T}`);
    await call("ben", "POST", `move/${P}?from=${T}`);
    expect(await shares()).toEqual(["ben"]);
    await remove("ben", null, P);
    expect(await shares()).toEqual([]);
  });
});

describe("when a team changes", () => {
  test("a deleted team's projects go to its owner's trash", async () => {
    await save("ben", T, P, "one");
    await save("ben", T, project(2), "two");
    await remove("ben", T, project(2));
    await fromSite("DELETE", T);
    at.teams = [];
    expect(await trash("ben")).toEqual([]);
    const items = await trash("ana");
    expect(items.map((item) => item.team)).toEqual([null, null]);
    for (const { id } of items) await call("ana", "POST", `trash/${id}`);
    expect(await open("ana", null, P)).toBe("one");
    expect(await open("ana", null, project(2))).toBe("two");
  });

  test("a new owner needs room for all of it, and then it uses theirs", async () => {
    await save("ben", T, P, mb(3));
    await save("ben", T, project(2), mb(2));
    await remove("ben", T, project(2));
    await save("ben", null, project(3), mb(1));
    const hand = (storageMb: number) => fromSite("POST", T, { owner: "ben", storageMb }).then(json);
    expect((await hand(5)).ok).toBe(false);
    expect(await cloudUsage("ana")).toMatchObject({ teams: 5 * MB });
    expect((await hand(6)).ok).toBe(true);
    expect(await cloudUsage("ana")).toMatchObject({ bytes: 0 });
    expect(await cloudUsage("ben")).toMatchObject({ own: MB, teams: 5 * MB });
  });

  test("storage follows the site when a handover stopped halfway", async () => {
    await save("ben", T, P, mb(1));
    team.owner = "ben";
    await teamsOf("ana");
    expect(await cloudUsage("ana")).toMatchObject({ bytes: 0 });
    expect(await cloudUsage("ben")).toMatchObject({ teams: MB });
  });

  test("deleting an account takes its projects, its trash, and its teams at once", async () => {
    at.teams.push({ id: T2, name: "Ben's", owner: "ben", people: ["ben", "ana"], projects: 5 });
    await save("ana", null, P, "own");
    await save("ana", null, project(2), "trashed");
    await remove("ana", null, project(2));
    await save("ben", T, project(3), "in ana's team");
    await save("ana", T2, project(4), "in ben's team");
    // From before each save had its own file, then moved to a team that stays.
    at.files.set(`projects/ana/${project(5)}.sprocket`, new TextEncoder().encode("old").buffer);
    await db.insert(cloudProject).values({
      userId: "ana",
      projectId: project(5),
      name: "Old",
      size: 3,
      updatedAt: new Date(NOW),
    });
    await call("ana", "POST", `move/${project(5)}?to=${T2}`);
    await call("ben", "POST", `shares/${project(3)}?name=x&team=${T}`, "shared");
    await forgetAccount("ana");
    expect(await open("ben", T2, project(4))).toBe("in ben's team");
    expect(await open("ben", T2, project(5))).toBe("old");
    expect(at.files.size).toBe(2);
    expect(await db.select().from(cloudTrash)).toEqual([]);
    expect(await db.select().from(sharedProject)).toEqual([]);
    const rows = await db.select().from(cloudProject);
    expect(rows.map((row) => row.addedBy)).toEqual([null, null]);
  });
});

describe("a team that belongs to an organization", () => {
  beforeEach(() => {
    at.teams = [
      {
        id: T,
        name: "Red",
        owner: "school",
        people: ["ana", "ben", "cat"],
        managers: ["ana"],
        projects: null,
      },
      { id: T2, name: "Outside", owner: "ana", people: ["ana", "eve"], projects: 5 },
    ];
  });

  test("uses the organization's storage, and nobody's own", async () => {
    at.storage.school = 1;
    expect(await save("ben", T, P, mb(1))).toMatchObject({ status: 200 });
    expect(await cloudUsage("ana")).toMatchObject({ bytes: 0 });
    expect(await cloudUsage("ben")).toMatchObject({ bytes: 0 });
    expect((await save("cat", T, project(2), mb(1))).error).toBe(
      "The team's organization doesn't have room in Sprocket Cloud for this project.",
    );
  });

  test("lets whoever manages it, or added a project, move or delete it", async () => {
    await save("ben", T, P);
    expect((await remove("cat", T, P)).status).toBe(403);
    expect((await call("cat", "POST", `move/${P}?from=${T}`)).status).toBe(403);
    expect(await teamsOf("ana")).toMatchObject([{ mine: false, projects: [{ manage: true }] }, {}]);
    expect((await remove("ana", T, P)).status).toBe(200);
    expect(await trash("ana")).toHaveLength(1);
    expect(await trash("cat")).toEqual([]);
    expect(await trash("ben")).toHaveLength(1);
  });

  test("never lets its projects out to a team or a link", async () => {
    await save("ana", T, P);
    expect((await call("ana", "POST", `move/${P}?from=${T}&to=${T2}`)).status).toBe(403);
    const shared = await call("ana", "POST", `shares/${P}?name=x&team=${T}`, "shared");
    expect([shared.status, (await json(shared)).error]).toEqual([
      403,
      "Projects in an organization's team can't be shared outside it.",
    ]);
    expect(await db.select().from(sharedProject)).toEqual([]);
  });

  test("goes to the trash of whoever deletes it, and stays when an account is deleted", async () => {
    await save("ben", T, P, "ben's");
    await forgetAccount("ben");
    await forgetAccount("ana");
    expect(await open("cat", T, P)).toBe("ben's");
    await fromSite("POST", T, { owner: "cat" });
    await fromSite("DELETE", T);
    at.teams = [];
    expect(await trash("cat")).toMatchObject([{ name: "Game", team: null }]);
  });
});
