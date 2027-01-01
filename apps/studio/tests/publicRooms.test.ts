import { b, check, printTypeScript, registerExtension, unregisterExtension } from "@sprocket/lang";
import type { PublicList } from "@sprocket/multiplayer/room";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { publicListOf } from "../../rooms/src/publicList.ts";
import { fakeRooms } from "../../../packages/multiplayer/tests/rooms.ts";
import { NETWORKING } from "../src/networking/ids.ts";
import { setSharedMatch } from "../src/networking/matchPlace.ts";
import { setRoomsOff } from "../src/networking/roomsOff.ts";
import { memoryD1 } from "./d1.ts";

const at = vi.hoisted(() => ({ env: {} as Record<string, unknown>, d1: undefined as unknown }));
vi.mock("cloudflare:workers", () => ({ env: at.env, waitUntil: () => {} }));
vi.mock("void/storage", () => ({ storage: { delete: async () => {} } }));
vi.mock("void/db", async (actual) => {
  const real = await actual<typeof import("void/db")>();
  const db = new Proxy({}, { get: (_, key) => Reflect.get(real.createDb(at.d1 as never), key) });
  return { ...real, db };
});

const { db, eq } = await import("void/db");
const { publicRoom, rateLimit, sharedProject } = await import("../db/schema.ts");
const { PUBLIC_ROOMS, servePublicRooms } = await import("../src/cloud/publicRooms.ts");
const { createNetworking } = await import("../src/networking/extension.ts");

const STUDIO = "http://studio.test";
const SECRET = "rooms-secret-for-tests";
const SHARE = "a".repeat(20);
const OTHER = "b".repeat(20);

const addShare = (id: string) =>
  db.insert(sharedProject).values({
    id,
    userId: `owner-${id}`,
    projectId: id,
    name: "My Game",
    username: "sam",
    size: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
  });

/** What `serveShared` does with `/api/shared/<id>/rooms`. */
async function studio(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const request = new Request(input instanceof Request ? input : String(input), init);
  const id = /^\/api\/shared\/([^/]+)\/rooms$/.exec(new URL(request.url).pathname)?.[1] ?? "";
  const [share] = await db.select().from(sharedProject).where(eq(sharedProject.id, id));
  return share ? servePublicRooms(request, share) : new Response(null, { status: 404 });
}

const list = async (share = SHARE) => {
  const response = await studio(`${STUDIO}/api/shared/${share}/rooms`);
  return response.ok
    ? ((await response.json()) as { rooms: Record<string, unknown>[] }).rooms
    : response.status;
};
const tell = (body: object, { share = SHARE, secret = SECRET } = {}) =>
  studio(`${STUDIO}/api/shared/${share}/rooms`, {
    method: "POST",
    headers: { authorization: `Bearer ${secret}` },
    body: JSON.stringify(body),
  });
const codes = "ABCDEFGHJKMNPQRSTUVWXYZ".split("");
const code = (n: number) => `AAA${codes[Math.floor(n / 23)]}${codes[n % 23]}`;

const pass = (ms = 200) => vi.advanceTimersByTimeAsync(ms);

beforeEach(async () => {
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date", "performance"],
  });
  vi.stubGlobal("fetch", studio);
  vi.stubGlobal("location", new URL(`${STUDIO}/embed`));
  at.d1 = memoryD1();
  at.env.MATCHES_SECRET = SECRET;
  await addShare(SHARE);
  await addShare(OTHER);
  setSharedMatch(SHARE, 1);
});
afterEach(() => {
  setRoomsOff(() => false);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the list", () => {
  test("only the rooms server can change it", async () => {
    const room = { code: "ABCDE", players: 1, capacity: 8 };
    for (const secret of ["", "wrong", SECRET.toUpperCase()])
      expect((await tell(room, { secret })).status).toBe(404);
    expect(await list()).toEqual([]);
    expect((await tell(room)).status).toBe(200);
    expect(await list()).toEqual([room]);
    at.env.MATCHES_SECRET = "";
    expect((await tell({ ...room, code: "ABCDF" }, { secret: "" })).status).toBe(404);
  });

  test("each project has only its rooms, and a made-up project has none", async () => {
    await tell({ code: "ABCDE", players: 1, capacity: 8 });
    expect(await list(OTHER)).toEqual([]);
    expect(
      (await tell({ code: "ABCDF", players: 1, capacity: 8 }, { share: "z".repeat(20) })).status,
    ).toBe(404);
    // Another project can't take it off.
    await tell({ code: "ABCDE", closed: true }, { share: OTHER });
    expect(await list()).toHaveLength(1);
    await tell({ code: "ABCDE", closed: true });
    expect(await list()).toEqual([]);
  });

  test("shows rooms with space, the most players first, and drops ones not heard from", async () => {
    await tell({ code: "ABCDE", players: 1, capacity: 8 });
    await tell({ code: "ABCDF", players: 5, capacity: 8 });
    await tell({ code: "ABCDG", players: 4, capacity: 4 });
    expect(((await list()) as { code: string }[]).map((r) => r.code)).toEqual(["ABCDF", "ABCDE"]);
    await tell({ code: "ABCDG", players: 3, capacity: 4 });
    expect(await list()).toHaveLength(3);
    await pass(PUBLIC_ROOMS.fresh - 1000);
    await tell({ code: "ABCDE", players: 1, capacity: 8 });
    await pass(2000);
    expect(await list()).toEqual([{ code: "ABCDE", players: 1, capacity: 8 }]);
    // Old rows go when the next room opens.
    await tell({ code: "ABCDH", players: 1, capacity: 8 });
    expect(await db.select().from(publicRoom)).toHaveLength(2);
  });

  test("a project that's hidden or taken down has no list, and takes no rooms", async () => {
    for (const change of [{ hiddenAt: new Date() }, { removedAt: new Date() }]) {
      await tell({ code: "ABCDE", players: 1, capacity: 8 });
      await db.update(sharedProject).set(change).where(eq(sharedProject.id, SHARE));
      expect(await list()).toBe(404);
      expect((await tell({ code: "ABCDE", players: 2, capacity: 8 })).status).toBe(404);
      await db
        .update(sharedProject)
        .set({ hiddenAt: null, removedAt: null })
        .where(eq(sharedProject.id, SHARE));
    }
  });

  test("has limits for a project, for everyone, and for one address", async () => {
    for (let i = 0; i < PUBLIC_ROOMS.inProject; i++)
      expect((await tell({ code: code(i), players: 1, capacity: 8 })).status).toBe(200);
    expect((await tell({ code: "ZZZZZ", players: 1, capacity: 8 })).status).toBe(429);
    // One that's on it still says it's there.
    expect((await tell({ code: code(0), players: 2, capacity: 8 })).status).toBe(200);
    const more = PUBLIC_ROOMS.inAll - PUBLIC_ROOMS.inProject;
    await db.insert(publicRoom).values(
      Array.from({ length: more }, (_, i) => ({
        code: code(100 + i),
        shareId: "someone else's",
        players: 1,
        capacity: 8,
        createdAt: new Date(),
        seenAt: new Date(),
      })),
    );
    expect((await tell({ code: "ZZZZZ", players: 1, capacity: 8 }, { share: OTHER })).status).toBe(
      429,
    );

    await db.delete(publicRoom);
    const from = "203.0.113.7";
    for (let i = 0; i < PUBLIC_ROOMS.opensPerHour; i++)
      expect((await tell({ code: code(i), players: 1, capacity: 8, from })).status).toBe(200);
    expect((await tell({ code: "ZZZZZ", players: 1, capacity: 8, from })).status).toBe(403);
    expect(
      (await tell({ code: "ZZZZZ", players: 1, capacity: 8, from: "198.51.100.1" })).status,
    ).toBe(200);
  });

  test("takes only so many rooms in a day, and then writes nothing", async () => {
    const today = Math.floor(Date.now() / 86_400_000);
    await db
      .insert(rateLimit)
      .values({ key: "public-rooms", window: today, count: PUBLIC_ROOMS.addsPerDay - 1 });
    expect((await tell({ code: "ABCDE", players: 1, capacity: 8 })).status).toBe(200);
    for (let i = 0; i < 3; i++)
      expect((await tell({ code: "ABCDF", players: 1, capacity: 8 })).status).toBe(429);
    const [count] = await db.select().from(rateLimit).where(eq(rateLimit.key, "public-rooms"));
    expect(count?.count).toBe(PUBLIC_ROOMS.addsPerDay);
    expect((await tell({ code: "ABCDE", players: 2, capacity: 8 })).status).toBe(200);
    await pass(86_400_000);
    expect((await tell({ code: "ABCDF", players: 1, capacity: 8 })).status).toBe(200);
  });

  test("refuses anything that isn't a room", async () => {
    for (const body of [
      {},
      { code: "hello world", players: 1, capacity: 8 },
      { code: "ABCDE", players: 0, capacity: 8 },
      { code: "ABCDE", players: "Ana", capacity: 8 },
      { code: "ABCDE", players: 1 },
    ])
      expect((await tell(body)).status).toBe(400);
  });
});

describe("a game played from its link", () => {
  const rooms = () => {
    const made = fakeRooms(undefined, (room): { publicList: PublicList } => ({
      publicList: publicListOf({ url: STUDIO, secret: SECRET }, room),
    }));
    return () => {
      const { extension, room } = createNetworking(made.open);
      const run = async (opcode: string, ...args: (string | number)[]) =>
        extension.behaviors[opcode]!.run!({ args } as never);
      const wait = async (opcode: string, ...args: (string | number)[]) => {
        const done = run(opcode, ...args);
        await vi.waitFor(async () => {
          let settled = false;
          void done.then(() => (settled = true));
          await pass(1);
          expect(settled).toBe(true);
        });
        return done;
      };
      return { extension, room, run, wait };
    };
  };

  test("a room is private unless the game asks", async () => {
    const [ana, ben] = [0, 1].map(rooms());
    await ana!.wait("createRoom", "Ana");
    expect(await ana!.run("isRoomPublic")).toBe(false);
    expect(await ben!.wait("publicRoomCodes")).toEqual([]);
  });

  test("a public room is found and joined, and nobody's name is ever in the list", async () => {
    const play = rooms();
    const [ana, ben] = [play(), play()];
    await ana.wait("createPublicRoom", "Anastasia");
    expect(await ana.run("isRoomPublic")).toBe(true);
    const [found] = (await ben.wait("publicRoomCodes")) as string[];
    expect(found).toBe(ana.room.code);
    expect([
      await ben.run("publicRoomPlayers", found!),
      await ben.run("publicRoomCapacity", found!.toLowerCase()),
      await ben.run("publicRoomPlayers", "ZZZZZ"),
    ]).toEqual([1, 8, 0]);
    await ben.wait("joinRoom", found!, "Benjamin");
    expect(ben.room.nameOf(1)).toBe("Anastasia");
    await pass(25_000);
    const answer = await (await studio(`${STUDIO}/api/shared/${SHARE}/rooms`)).text();
    expect(JSON.parse(answer)).toEqual({ rooms: [{ code: found, players: 2, capacity: 8 }] });
    expect(JSON.stringify(await db.select().from(publicRoom))).not.toMatch(/Ana|Ben|203\.0/);
    ana.room.leave();
    ben.room.leave();
    await vi.waitFor(async () => expect(await db.select().from(publicRoom)).toEqual([]));
  });

  test("asking every frame asks the studio once in ten seconds", async () => {
    const ana = rooms()();
    const fetched = vi.fn(studio);
    vi.stubGlobal("fetch", fetched);
    for (let i = 0; i < 100; i++) {
      await ana.wait("publicRoomCodes");
      await pass(100);
    }
    expect(fetched.mock.calls.length).toBeLessThanOrEqual(3);
  });

  test("a project that says it's another one, which isn't shared, gets a private room", async () => {
    setSharedMatch("z".repeat(20), 1);
    const ana = rooms()();
    await ana.wait("createPublicRoom", "Ana");
    expect([ana.room.status, ana.room.isPublic, ana.room.problem]).toEqual(["in", false, ""]);
    expect(await ana.wait("publicRoomCodes")).toEqual([]);
  });

  test("a studio that doesn't answer leaves a private room, and says so for the list", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("Failed to fetch");
    });
    const ana = rooms()();
    expect(await ana.wait("publicRoomCodes")).toEqual([]);
    expect(ana.room.problem).toMatch(/Couldn't get the public rooms/);
    await ana.wait("createPublicRoom", "Ana");
    expect([ana.room.status, ana.room.isPublic]).toEqual(["in", false]);
  });

  test("the address can't make one public in the studio or on someone's own server", async () => {
    const ana = rooms()();
    await ana.run("setRoomServer", "ws://localhost:3004");
    await ana.wait("createPublicRoom", "Ana");
    expect([ana.room.status, ana.room.isPublic]).toEqual(["in", false]);
    expect(await list()).toEqual([]);
  });

  test("with rooms off, there's no list, and nothing asks for it", async () => {
    await tell({ code: "ABCDE", players: 1, capacity: 8 });
    setRoomsOff(() => true);
    const fetched = vi.fn(studio);
    vi.stubGlobal("fetch", fetched);
    const { networking } = await import("../src/networking/extension.ts");
    const run = (opcode: string, ...args: string[]) =>
      networking.behaviors[opcode]!.run!({ args } as never);
    expect(await run("publicRoomCodes")).toEqual([]);
    expect(run("roomProblem")).toBe("This account can't join multiplayer rooms.");
    await run("createPublicRoom", "Kid");
    expect([run("inRoom"), run("roomProblem")]).toEqual([
      false,
      "This account can't join multiplayer rooms.",
    ]);
    await run("joinRoom", "ABCDE", "Kid");
    expect(run("inRoom")).toBe(false);
    expect(fetched).not.toHaveBeenCalled();
  });

  test("the blocks check, and print as code", () => {
    const { extension } = rooms()();
    registerExtension(extension);
    const code = b.text("ABCDE");
    const program = b.program({
      scripts: [
        b.onStart([
          b.let("codes", b.extValue(NETWORKING, "publicRoomCodes")),
          b.let("players", b.extValue(NETWORKING, "publicRoomPlayers", {}, [code])),
          b.let("capacity", b.extValue(NETWORKING, "publicRoomCapacity", {}, [code])),
          b.ext(NETWORKING, "createPublicRoom", {}, [b.text("Ana")]),
          b.let("isPublic", b.extValue(NETWORKING, "isRoomPublic")),
        ]),
      ],
    });
    expect(check(program).diagnostics).toEqual([]);
    const printed = printTypeScript(program).code;
    for (const line of [
      "= await publicRoomCodes();",
      '= publicRoomPlayers("ABCDE");',
      '= publicRoomCapacity("ABCDE");',
      'await createPublicRoom("Ana");',
      "= isRoomPublic();",
    ])
      expect(printed).toContain(line);
    unregisterExtension(extension.id);
  });
});
