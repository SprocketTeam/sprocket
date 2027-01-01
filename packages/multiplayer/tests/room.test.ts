import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { RoomClient } from "../src/client.ts";
import { cleanCode, cleanName, makeCode, MAX_PLAYERS } from "../src/protocol.ts";
import {
  KEEP_PLACE,
  KEEP_ROOM,
  LIMITS,
  isOver,
  overAt,
  received,
  SILENT,
  type RoomRecord,
} from "../src/room.ts";
import { fakeRooms } from "./rooms.ts";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const pass = (ms = 200) => vi.advanceTimersByTimeAsync(ms);

async function roomOfTwo() {
  const rooms = fakeRooms();
  const ana = rooms.client();
  const ben = rooms.client();
  await ana.create("Ana");
  await ben.join(ana.code, "Ben");
  await pass();
  return { rooms, ana, ben };
}

describe("codes and names", () => {
  test("a code can be typed with spaces, dashes, and small letters", () => {
    const code = makeCode();
    expect(cleanCode(` ${code.slice(0, 2).toLowerCase()}-${code.slice(2)} `)).toBe(code);
    expect(cleanCode("ABC")).toBe("");
    expect(cleanCode("ABCD0")).toBe("");
  });

  test("a name loses line breaks and hidden characters, and is cut whole", () => {
    expect(cleanName("  A\u202En\na  ")).toBe("Ana");
    expect(cleanName("🐸".repeat(30))).toBe("🐸".repeat(16));
  });
});

describe("a room", () => {
  test("gives numbers in order, and the first player is the host", async () => {
    const { ana, ben } = await roomOfTwo();
    expect([ana.me, ben.me]).toEqual([1, 2]);
    expect([ana.isHost, ben.isHost]).toEqual([true, false]);
    expect(ana.nameOf(2)).toBe("Ben");
    expect(ben.nameOf(1)).toBe("Ana");
  });

  test("shares what players and the host set", async () => {
    const { ana, ben } = await roomOfTwo();
    ben.share("x", 40);
    ana.setRoom("phase", "play");
    ana.give(2, "score", 3);
    expect(ben.valueOf(2, "x")).toBe(40);
    await pass();
    expect(ana.valueOf(2, "x")).toBe(40);
    expect(ben.roomValue("phase")).toBe("play");
    expect(ben.valueOf(2, "score")).toBe(3);
  });

  test("a player can't set the room's values or overrule the host's", async () => {
    const { rooms, ana, ben } = await roomOfTwo();
    ana.give(2, "score", 3);
    ana.setRoom("phase", "play");
    ben.setRoom("phase", "mine");
    ben.share("score", 999);
    await pass();
    expect([ana.valueOf(2, "score"), ben.valueOf(2, "score")]).toEqual([3, 3]);
    // Past the client's own check, as a changed client would.
    const line = [...rooms.roomOf(ana.code).lines][1]!;
    await received(rooms.hostOf(ana.code), line.connection, {
      type: "room",
      set: { phase: "mine" },
    });
    await pass();
    expect([ana.roomValue("phase"), ben.roomValue("phase")]).toEqual(["play", "play"]);
  });

  test("joining a room that isn't there, a bad code, and a full room say so", async () => {
    const { rooms, ana } = await roomOfTwo();
    const late = rooms.client();
    await late.join("ZZZZZ", "Cy");
    expect(late.problem).toMatch(/no room/);
    await late.join("nope", "Cy");
    expect(late.problem).toMatch(/isn't a room code/);
    for (let i = 3; i <= MAX_PLAYERS; i++) await rooms.client().join(ana.code, `P${i}`);
    await late.join(ana.code, "Cy");
    expect(late.problem).toMatch(/full/);
    expect(late.inRoom).toBe(false);
  });

  test("with no server, joining fails instead of hanging", async () => {
    const rooms = fakeRooms();
    rooms.down.now = true;
    const ana = rooms.client();
    await ana.create("Ana");
    expect(ana.status).toBe("out");
    expect(ana.problem).toMatch(/internet/);
  });

  test("players who join at the same moment get different numbers", async () => {
    const { rooms, ana } = await roomOfTwo();
    const more = [rooms.client(), rooms.client(), rooms.client()];
    await Promise.all(more.map((c, i) => c.join(ana.code, `P${i}`)));
    expect(new Set(more.map((c) => c.me)).size).toBe(3);
  });

  test("the clock is the same for everyone", async () => {
    const { ana, ben } = await roomOfTwo();
    await pass(7000);
    expect(ana.clock()).toBeCloseTo(ben.clock(), 1);
    expect(ana.clock()).toBeGreaterThan(7);
  });
});

describe("dropped connections", () => {
  test("come back with the same number, score, and room", async () => {
    const { rooms, ana, ben } = await roomOfTwo();
    ana.setRoom("phase", "play");
    ana.give(2, "score", 5);
    ben.share("x", 12);
    await pass();
    const { code } = ana;
    rooms.dropAll(code);
    await pass(20);
    expect([ana.status, ben.status]).toEqual(["reconnecting", "reconnecting"]);
    await pass(3000);
    expect([ana.status, ben.status]).toEqual(["in", "in"]);
    expect([ana.me, ben.me]).toEqual([1, 2]);
    expect(ana.valueOf(2, "score")).toBe(5);
    expect(ana.valueOf(2, "x")).toBe(12);
    expect(ben.roomValue("phase")).toBe("play");
    expect(ana.host).toBe(ben.host);
  });

  test("a silent connection is noticed on both sides", async () => {
    const { rooms, ana, ben } = await roomOfTwo();
    rooms.cutNewest(ana.code);
    rooms.down.now = true;
    await pass(SILENT + 10_000);
    expect(ana.has(2)).toBe(false);
    expect(ben.status).toBe("reconnecting");
    await pass(70_000);
    expect(ben.status).toBe("out");
    expect(ben.problem).toMatch(/Lost/);
  });

  test("a host who loses the network stops deciding, and takes the room's word when back", async () => {
    const { rooms, ana, ben } = await roomOfTwo();
    ana.setRoom("phase", "play");
    await pass();
    rooms.cutOldest(ana.code);
    rooms.down.now = true;
    ana.networkLost();
    await pass(2000);
    expect(ana.status).toBe("reconnecting");
    expect([ana.isHost, ana.host]).toEqual([false, 1]);
    ana.setRoom("phase", "results");
    ana.give(1, "score", 99);
    expect(ana.roomValue("phase")).toBe("play");
    await pass(SILENT + 5000);
    expect(ben.isHost).toBe(true);
    ben.setRoom("phase", "sudden death");
    rooms.down.now = false;
    await pass(6000);
    expect([ana.status, ana.isHost]).toEqual(["in", false]);
    expect(ana.roomValue("phase")).toBe("sudden death");
    expect(ana.valueOf(1, "score")).toBeUndefined();
  });

  test("losing the network doesn't drop a server that still answers", async () => {
    const { ana } = await roomOfTwo();
    ana.networkLost();
    await pass(3000);
    expect([ana.status, ana.isHost]).toEqual(["in", true]);
  });

  test("when the host goes, the next player is the host", async () => {
    const { ana, ben } = await roomOfTwo();
    ana.leave();
    await pass();
    expect(ben.isHost).toBe(true);
    expect(ben.count).toBe(1);
  });

  test("a hidden tab hands over being host, and leaving for good frees the number", async () => {
    const { rooms, ana, ben } = await roomOfTwo();
    ana.setAway(true);
    await pass();
    expect([ana.host, ben.host]).toEqual([2, 2]);
    // Ana's copy says she's still the host for a moment; the server doesn't take her word.
    ana.setAway(false);
    await pass();
    expect(ana.host).toBe(2);
    ben.leave();
    const cy = rooms.client();
    await cy.join(ana.code, "Cy");
    expect(cy.me).toBe(2);
    expect(cy.valueOf(2, "score")).toBeUndefined();
  });

  test("a dropped player's number is kept for a while, then given away", async () => {
    const { rooms, ana, ben } = await roomOfTwo();
    rooms.cutNewest(ana.code);
    rooms.down.now = true;
    await pass(SILENT + 5000);
    expect(ana.has(2)).toBe(false);
    rooms.down.now = false;
    const cy = rooms.client();
    await cy.join(ana.code, "Cy");
    expect(cy.me).toBe(3);
    ben.leave();
    await pass(KEEP_PLACE);
    const di = rooms.client();
    await di.join(ana.code, "Di");
    expect(di.me).toBe(2);
  });

  test("an empty room is gone after a minute", async () => {
    const { rooms, ana, ben } = await roomOfTwo();
    const { code } = ana;
    ana.setRoom("phase", "play");
    await pass();
    ana.leave();
    ben.leave();
    await pass(KEEP_ROOM + 1000);
    const cy = rooms.client();
    await cy.join(code, "Cy");
    expect(cy.problem).toMatch(/no room/);
  });
});

test("someone flooding the room is cut off", async () => {
  const { rooms, ana } = await roomOfTwo();
  const { code } = ana;
  const line = [...rooms.roomOf(code).lines][1]!;
  for (let i = 0; i < 100; i++)
    await received(rooms.hostOf(code), line.connection, { type: "share", set: { x: i } });
  expect(rooms.roomOf(code).lines.has(line)).toBe(false);
});

test("a game sending every frame stays well under the limit", async () => {
  const { ana, ben } = await roomOfTwo();
  for (let i = 0; i < 1200; i++) {
    ana.share("x", i);
    ana.setRoom("tick", i);
    ana.give(2, "score", i);
    await pass(16);
  }
  await pass();
  expect(ana.status).toBe("in");
  expect(ben.valueOf(1, "x")).toBe(1199);
});

test("a loop of messages can't get a player thrown out", async () => {
  const { ana, ben } = await roomOfTwo();
  for (let i = 0; i < 300; i++) {
    ana.say("spam", i);
    ana.manage({ locked: true });
    await pass(16);
  }
  await pass(1000);
  expect([ana.status, ben.status]).toEqual(["in", "in"]);
});

describe("the host's controls", () => {
  test("a locked room keeps new players out, but lets a dropped one back", async () => {
    const { rooms, ana, ben } = await roomOfTwo();
    ana.manage({ locked: true });
    const cy = rooms.client();
    await cy.join(ana.code, "Cy");
    expect(cy.problem).toBe("That room is locked.");
    rooms.dropAll(ana.code);
    await pass(3000);
    expect([ana.status, ben.status, ben.me]).toEqual(["in", "in", 2]);
    // Whoever came back first is the host.
    (ana.isHost ? ana : ben).manage({ locked: false });
    await cy.join(ana.code, "Cy");
    expect(cy.me).toBe(3);
  });

  test("a room's size, removing a player, and handing over the host", async () => {
    const { rooms, ana, ben } = await roomOfTwo();
    ana.manage({ size: 2 });
    const cy = rooms.client();
    await cy.join(ana.code, "Cy");
    expect(cy.problem).toBe("That room is full.");
    ana.manage({ host: 2 });
    await pass();
    expect([ana.isHost, ben.isHost]).toEqual([false, true]);
    ana.manage({ remove: 2 });
    await pass();
    expect(ben.status).toBe("in");
    ben.manage({ remove: 1 });
    await pass();
    expect([ana.status, ana.problem]).toEqual(["out", "You were removed from the room."]);
    expect(ben.numbers).toEqual([2]);
  });

  test("the server ignores controls from anyone else", async () => {
    const { rooms, ana, ben } = await roomOfTwo();
    const room = rooms.roomOf(ana.code);
    const line = [...room.lines].find((l) => l.connection.state?.number === 2)!;
    await received(rooms.hostOf(ana.code), line.connection, { type: "manage", remove: 1, host: 2 });
    await pass();
    expect([ana.isHost, ana.status, ben.isHost]).toEqual([true, "in", false]);
  });
});

test("changes are told once each, to everyone, with who changed", async () => {
  const rooms = fakeRooms();
  const heard: string[] = [];
  const hear = (who: string) =>
    new RoomClient(rooms.open, (e) =>
      heard.push(`${who} ${e.type} ${"key" in e ? e.key : ""} ${"player" in e ? e.player : ""}`),
    );
  const [ana, ben] = [hear("ana"), hear("ben")];
  await ana.create("Ana");
  ana.setRoom("phase", "play");
  await pass();
  await ben.join(ana.code, "Ben");
  await pass();
  expect(heard.toSorted()).toEqual([
    "ana host  1",
    "ana joined  2",
    "ana room phase ",
    "ben host  1",
    "ben room phase ",
  ]);
  heard.length = 0;
  ana.give(2, "score", 1);
  ana.give(2, "score", 1);
  await pass();
  expect(heard).toEqual(["ana value score 2", "ben value score 2"]);
});

describe("dropped players", () => {
  /** Ben's connection ends and can't come back. */
  async function benDrops(rules: Parameters<RoomClient["manage"]>[0]) {
    const two = await roomOfTwo();
    two.ana.manage(rules);
    two.ben.share("x", 7);
    two.ana.give(2, "score", 3);
    await pass();
    two.ben.retryFor = 0;
    [...two.rooms.roomOf(two.ana.code).lines][1]!.close();
    await pass();
    return two;
  }

  test("stay in the room with their values when the host keeps them", async () => {
    const { ana, ben } = await benDrops({ keepDropped: true });
    expect([ben.status, ben.problem]).toEqual(["out", "Lost the connection to the room."]);
    expect([ana.has(2), ana.isConnected(2)]).toEqual([true, false]);
    expect([ana.valueOf(2, "x"), ana.valueOf(2, "score")]).toEqual([7, 3]);
    await pass(KEEP_PLACE + 6000);
    expect(ana.has(2)).toBe(false);
  });

  test("someone who joins later sees them too, and hiding them again tells everyone", async () => {
    const { rooms, ana } = await benDrops({ keepDropped: true });
    const cy = rooms.client();
    await cy.join(ana.code, "Cy");
    expect([cy.has(2), cy.isConnected(2), cy.valueOf(2, "x")]).toEqual([true, false, 7]);
    ana.manage({ keepDropped: false });
    await pass();
    expect([ana.numbers, cy.numbers]).toEqual([
      [1, 3],
      [1, 3],
    ]);
  });

  test("their places last as long as the host says, within the server's limit", async () => {
    const { rooms, ana } = await benDrops({ keepDropped: true, keepPlace: 100_000 });
    await pass((LIMITS.keepPlace - 20) * 1000);
    expect(ana.has(2)).toBe(true);
    await pass(30_000);
    expect(ana.has(2)).toBe(false);
    const cy = rooms.client();
    await cy.join(ana.code, "Cy");
    expect(cy.me).toBe(2);
  });
});

describe("player IDs", () => {
  const device = () => {
    const kept = new Map<string, string>();
    return {
      get: (key: string) => kept.get(key) ?? null,
      set: (key: string, secret: string) => void kept.set(key, secret),
    };
  };

  test("everyone gets one, and a chosen one gives the place back after closing the game", async () => {
    const { rooms, ana } = await roomOfTwo();
    expect(ana.idOf(2)).toMatch(/^[\w-]{36}$/);
    const mine = device();
    const cy = new RoomClient(rooms.open, () => {}, mine);
    cy.id = "cy";
    await cy.join(ana.code, "Cy");
    await pass();
    cy.share("color", "red");
    ana.give(3, "score", 9);
    await pass();
    cy.close();
    await pass();
    const di = rooms.client();
    await di.join(ana.code, "Di");
    expect(di.me).toBe(4);
    const again = new RoomClient(rooms.open, () => {}, mine);
    again.id = "cy";
    await again.join(ana.code, "Cy");
    expect(again.me).toBe(3);
    expect([again.valueOf(3, "color"), again.valueOf(3, "score")]).toEqual(["red", 9]);
    await pass();
    expect(di.idOf(3)).toBe("cy");
  });

  test("can't be taken by someone else, and nobody hears the secret behind one", async () => {
    const { rooms, ana } = await roomOfTwo();
    const cy = rooms.client();
    cy.id = "cy";
    await cy.join(ana.code, "Cy");
    const fake = rooms.client();
    fake.id = " cy ";
    await fake.join(ana.code, "Cy");
    expect(fake.problem).toMatch(/already has that player ID/);
    const { record } = rooms.roomOf(ana.code);
    const { session } = JSON.parse(record!).members[2];
    const heard: string[] = [];
    const socket = rooms.open(ana.code);
    socket.onmessage = ({ data }) => heard.push(String(data));
    socket.onopen = () =>
      socket.send(
        JSON.stringify({
          type: "join",
          protocol: 1,
          name: "Di",
          session: crypto.randomUUID(),
          how: "join",
          own: {},
          away: false,
        }),
      );
    await pass();
    expect(heard.join()).toContain('"cy"');
    expect(heard.join()).not.toContain(session);
  });
});

describe("when an empty room ends", () => {
  const member = (more: object) => ({
    number: 1,
    name: "Ana",
    session: "s",
    away: false,
    given: {},
    ...more,
  });
  const room = (more: Partial<RoomRecord>): RoomRecord => ({
    openedAt: 0,
    host: 0,
    members: [],
    values: {},
    ...more,
  });

  test("is never while someone is there", () => {
    const record = room({ members: [member({ connection: "c" })] });
    expect(overAt(record)).toBeUndefined();
    expect(isOver(record, 1e12)).toBe(false);
  });

  test("is after the time the room is kept", () => {
    const record = room({ emptyAt: 1000 });
    expect(overAt(record)).toBe(1000 + KEEP_ROOM);
    expect(isOver(record, 1000 + KEEP_ROOM)).toBe(false);
    expect(isOver(record, 1001 + KEEP_ROOM)).toBe(true);
  });

  test("waits for a place that is kept longer", () => {
    const members = [member({ leftAt: 900 })];
    expect(overAt(room({ emptyAt: 1000, keepRoom: 0, keepPlace: 120, members }))).toBe(120_900);
  });
});

describe("a server of your own", () => {
  test("allows more players, codes you pick, and rooms that wait", async () => {
    const rooms = fakeRooms({ players: 30, keepPlace: 1000, keepRoom: 1000 });
    const client = () => {
      const made = rooms.client();
      made.server = "ws://localhost:3004";
      return made;
    };
    const first = client();
    await first.createWith("class 4b", "Ana");
    expect([first.code, first.most]).toEqual(["CLASS-4B", 30]);
    const others = Array.from({ length: 29 }, client);
    for (const other of others) await other.join("Class-4B", "Player");
    await pass();
    expect(first.count).toBe(30);
    const late = client();
    await late.join("class-4b", "Late");
    expect(late.problem).toBe("That room is full.");
    first.manage({ keepRoom: 900 });
    first.setRoom("level", 5);
    await pass();
    for (const c of [first, ...others]) c.leave();
    await pass(800_000);
    await late.join("class-4b", "Late");
    expect([late.isHost, late.roomValue("level")]).toEqual([true, 5]);
  });

  test("is needed to pick a code, and a wrong address says so", async () => {
    const mine = fakeRooms().client();
    await mine.createWith("class", "Ana");
    expect(mine.problem).toMatch(/your own room server/);
    mine.server = "none";
    await mine.create("Ana");
    expect(mine.problem).toMatch(/room server's address/);
  });
});
