import { beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { sharedProject } from "../db/schema.ts";
import { memoryD1 } from "./d1.ts";

const at = vi.hoisted(() => ({
  d1: undefined as unknown,
  asked: [] as Record<string, unknown>[],
  site: (async () => null) as () => Promise<Response | null>,
}));

vi.mock("../src/cloud/askSite.ts", () => ({
  askSite: async (_: string, body: Record<string, unknown>) => {
    at.asked.push(body);
    return at.site();
  },
}));
vi.mock("void/db", async (actual) => {
  const real = await actual<typeof import("void/db")>();
  const db = new Proxy({}, { get: (_, key) => Reflect.get(real.createDb(at.d1 as never), key) });
  return { ...real, db };
});

const { checkName, dropNameCheck, namesFor, nameState, serveNameReview, UNNAMED } =
  await import("../src/cloud/nameCheck.ts");
const { db } = await import("void/db");

const ID = "abcdefghijkmnpqrstuv";
const now = new Date();
const says = (status: string) => async () => Response.json({ status });
const row = async () => (await db.select().from(sharedProject))[0]!;
const names = async () => {
  const { name, pendingName } = await row();
  return [name, pendingName];
};
const staff = async (body: unknown) => {
  const response = await serveNameReview(
    new Request("http://studio.test/api/shared/name", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  );
  return ((await response.json()) as { status?: string }).status ?? response.status;
};

beforeEach(async () => {
  at.d1 = memoryD1();
  at.asked = [];
  at.site = async () => null;
  await db.insert(sharedProject).values({
    ...namesFor("Space Game", undefined),
    id: ID,
    userId: "me",
    projectId: "p1",
    username: "sam",
    size: 1,
    version: 1,
    createdAt: now,
    updatedAt: now,
  });
});

test("a new name waits, and the approved one stays", () => {
  expect(namesFor("Game", undefined)).toEqual({ name: UNNAMED, pendingName: "Game" });
  expect(namesFor("New", { name: "Old", pendingName: null })).toEqual({
    name: "Old",
    pendingName: "New",
  });
  expect(namesFor("Old", { name: "Old", pendingName: "New" })).toEqual({
    name: "Old",
    pendingName: null,
  });
  expect(nameState({ name: "Old", pendingName: "New" })).toEqual({ waitingName: "New" });
  expect(nameState({ name: "Old", pendingName: "" })).toEqual({ nameRefused: true });
  expect(nameState({ name: "Old", pendingName: null })).toEqual({});
});

describe("the site's check", () => {
  test("a safe name shows at once, and only the name, share, and account are sent", async () => {
    at.site = says("approved");
    expect(await checkName(await row())).toMatchObject({ name: "Space Game", pendingName: null });
    expect(await names()).toEqual(["Space Game", null]);
    expect(at.asked).toEqual([{ kind: "project", targetId: ID, userId: "me", text: "Space Game" }]);
    await checkName(await row());
    expect(at.asked).toHaveLength(1);
  });

  test("a name waits when it isn't allowed, or the site doesn't answer or breaks", async () => {
    for (const site of [
      says("waiting"),
      async () => null,
      async () => Response.json({ status: "approved" }, { status: 500 }),
      async () => new Response("?"),
    ]) {
      at.site = site;
      await checkName(await row());
      expect(await names()).toEqual([UNNAMED, "Space Game"]);
    }
  });

  test("a late answer about an old name doesn't approve the new one", async () => {
    at.site = async () => {
      await db.update(sharedProject).set({ pendingName: "Newer" });
      return Response.json({ status: "approved" });
    };
    await checkName(await row());
    expect(await names()).toEqual([UNNAMED, "Newer"]);
  });

  test("ending a share drops its waiting name", async () => {
    await dropNameCheck(await row());
    await dropNameCheck({ id: ID, pendingName: null });
    expect(at.asked).toEqual([{ kind: "project", targetId: ID }]);
  });
});

describe("staff's answer", () => {
  test("approving shows the name, and saying it twice is fine", async () => {
    const yes = { id: ID, text: "Space Game", approved: true };
    expect(await staff(yes)).toBe("done");
    expect(await staff(yes)).toBe("done");
    expect(await names()).toEqual(["Space Game", null]);
  });

  test("refusing drops the name and tells the owner", async () => {
    const no = { id: ID, text: "Space Game", approved: false };
    expect(await staff(no)).toBe("done");
    expect(await staff(no)).toBe("done");
    expect(nameState(await row())).toEqual({ nameRefused: true });
    expect((await row()).name).toBe(UNNAMED);
  });

  test("an answer about another name or a share that ended changes nothing", async () => {
    expect(await staff({ id: ID, text: "Older", approved: true })).toBe("changed");
    expect(await staff({ id: ID, text: "Older", approved: false })).toBe("changed");
    expect(await staff({ id: "gone", text: "Space Game", approved: true })).toBe("changed");
    expect(await names()).toEqual([UNNAMED, "Space Game"]);
    for (const body of [null, {}, { id: ID, text: "", approved: true }, { id: ID, text: "x" }])
      expect(await staff(body)).toBe(400);
  });
});
