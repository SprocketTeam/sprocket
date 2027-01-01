import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import {
  LIMITS,
  LIST_AGAIN,
  LIST_BURST,
  LIST_GAP,
  LIST_REFILL,
  received,
  type PublicList,
  type Seats,
} from "../src/room.ts";
import { fakeRooms } from "./rooms.ts";

const SHARE = "a".repeat(20);

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const pass = (ms = 200) => vi.advanceTimersByTimeAsync(ms);

/** The rooms server with a list that says `answer`, and what it was told. */
function table(answer: Awaited<ReturnType<PublicList["tell"]>> = "listed") {
  const told: (Seats | "removed")[] = [];
  const from: (string | undefined)[] = [];
  const list = { answer };
  const rooms = fakeRooms(LIMITS, () => ({
    allowsText: (text) => !text.includes("rude"),
    publicList: {
      tell: async (share, seats, address) => {
        expect(share).toBe(SHARE);
        told.push(seats);
        from.push(address);
        return list.answer;
      },
      remove: async () => void told.push("removed"),
    },
  }));
  return { rooms, told, from, list };
}

async function publicRoom(answer?: Awaited<ReturnType<PublicList["tell"]>>) {
  const at = table(answer);
  const ana = at.rooms.client();
  await ana.create("Ana", SHARE);
  const line = [...at.rooms.roomOf(ana.code).lines][0]!;
  return { ...at, ana, line, host: at.rooms.hostOf(ana.code) };
}

describe("which rooms are public", () => {
  test("none, until a game asks for one", async () => {
    const { rooms, told } = table();
    const [ana, ben] = [rooms.client(), rooms.client()];
    await ana.create("Ana");
    await ben.join(ana.code, "Ben");
    await pass(LIST_AGAIN * 2);
    expect([ana.isPublic, ben.isPublic, told]).toEqual([false, false, []]);
  });

  test("the game knows as soon as its room is ready, and so does everyone who joins", async () => {
    const { rooms, ana } = await publicRoom();
    expect([ana.status, ana.isPublic]).toEqual(["in", true]);
    const ben = rooms.client();
    await ben.join(ana.code, "Ben");
    expect(ben.isPublic).toBe(true);
    ana.leave();
    expect(ana.isPublic).toBe(false);
  });

  test("a room that the list refuses is a private one, and it never asks again", async () => {
    const { ana, told } = await publicRoom("no");
    expect([ana.status, ana.isPublic, ana.problem]).toEqual(["in", false, ""]);
    await pass(LIST_AGAIN * 3);
    expect(told).toHaveLength(1);
  });

  test("a full list is asked again later", async () => {
    const { ana, list } = await publicRoom("later");
    expect(ana.isPublic).toBe(false);
    list.answer = "listed";
    await pass(LIST_GAP + 6000);
    expect(ana.isPublic).toBe(true);
  });

  test("when the project stops being shared, the room goes on as a private one", async () => {
    const { ana, list, told } = await publicRoom();
    list.answer = "no";
    await pass(LIST_AGAIN + 6000);
    expect([ana.status, ana.isPublic]).toEqual(["in", false]);
    const before = told.length;
    await pass(LIST_AGAIN * 2);
    expect(told).toHaveLength(before);
  });

  test("a server without a list makes a private room at once", async () => {
    const rooms = fakeRooms();
    const ana = rooms.client();
    const made = ana.create("Ana", SHARE);
    await pass(10);
    await made;
    expect([ana.status, ana.isPublic]).toEqual(["in", false]);
  });

  test("an older server that never answers doesn't hold up the game for long", async () => {
    const rooms = fakeRooms(LIMITS, () => ({
      publicList: { tell: () => new Promise(() => {}), remove: async () => {} },
    }));
    const ana = rooms.client();
    let ready = false;
    void ana.create("Ana", SHARE).then(() => (ready = true));
    await pass(8000);
    expect([ready, ana.status, ana.isPublic]).toEqual([true, "in", false]);
  });

  test("only the one who makes the room can ask, and only while making it", async () => {
    const { rooms, told } = table();
    const ana = rooms.client();
    await ana.create("Ana");
    const { code } = ana;
    for (const how of ["join", "resume", "create"] as const) {
      const eve = rooms.open(code);
      await pass(1);
      eve.send(
        JSON.stringify({
          type: "join",
          protocol: 1,
          name: "Eve",
          session: crypto.randomUUID(),
          how,
          share: SHARE,
          own: {},
          away: false,
        }),
      );
      await pass();
    }
    expect(told).toEqual([]);
  });
});

describe("what the list hears", () => {
  test("only how many players there are and how many fit", async () => {
    const { rooms, ana, told } = await publicRoom();
    const ben = rooms.client();
    ben.id = "ben-id";
    await ben.join(ana.code, "Ben");
    await pass(LIST_GAP + 6000);
    expect(told).toEqual([
      { players: 1, capacity: 8 },
      { players: 2, capacity: 8 },
    ]);
  });

  test("the creator's address goes along once, and isn't kept", async () => {
    const { rooms, ana, from, line } = await publicRoom();
    ana.manage({ size: 4 });
    await pass(LIST_GAP + 6000);
    expect(from).toEqual(["203.0.113.7", undefined]);
    expect(JSON.stringify(line.connection.state)).not.toMatch(/203\.0/);
    expect(rooms.roomOf(ana.code).record).not.toMatch(/203\.0/);
  });

  test("a full room says so, and a place that's kept for someone counts", async () => {
    const { rooms, ana, told } = await publicRoom();
    ana.manage({ size: 2 });
    const ben = rooms.client();
    await ben.join(ana.code, "Ben");
    await pass(LIST_GAP + 6000);
    expect(told.at(-1)).toEqual({ players: 2, capacity: 2 });
    rooms.cutNewest(ana.code);
    rooms.down.now = true;
    await pass(25_000);
    expect(ana.has(2)).toBe(false);
    expect(told.at(-1)).toEqual({ players: 2, capacity: 2 });
    await pass(60_000);
    expect(told.at(-1)).toEqual({ players: 1, capacity: 2 });
  });

  test("a locked room and an empty one are taken off at once", async () => {
    const { ana, told } = await publicRoom();
    ana.manage({ locked: true });
    await pass();
    expect(told.at(-1)).toBe("removed");
    ana.manage({ locked: false });
    await pass(LIST_GAP + 6000);
    expect(told.at(-1)).toEqual({ players: 1, capacity: 8 });
    ana.leave();
    await pass();
    expect(told.at(-1)).toBe("removed");
    const before = told.length;
    // Nobody's here, so nothing wakes the room.
    await pass(LIST_AGAIN * 3);
    expect(told).toHaveLength(before);
  });

  test("a room that empties while the list adds it is taken off again", async () => {
    const told: string[] = [];
    let answer = () => {};
    const rooms = fakeRooms(LIMITS, () => ({
      publicList: {
        tell: () =>
          new Promise((resolve) => {
            told.push("add");
            answer = () => resolve("listed");
          }),
        remove: async () => void told.push("remove"),
      },
    }));
    const ana = rooms.client();
    void ana.create("Ana", SHARE);
    await pass(10);
    ana.leave();
    await pass(10);
    answer();
    await pass(10);
    expect(told.at(-1)).toBe("remove");
  });
});

describe("how often it writes", () => {
  test("a quiet room, every ten minutes", async () => {
    const { told } = await publicRoom();
    await pass(60 * 60_000);
    expect(told.length).toBeGreaterThanOrEqual(6);
    expect(told.length).toBeLessThanOrEqual(7);
  });

  test("a room that changes all the time, a few at once and then every five minutes", async () => {
    const { ana, told } = await publicRoom();
    const hours = 2;
    for (let i = 0; i < hours * 180; i++) {
      ana.manage({ size: 2 + (i % 6) });
      await pass(20_000);
    }
    const most = LIST_BURST + (hours * 3_600_000) / LIST_REFILL + 1;
    expect(told.length).toBeGreaterThan(most - 4);
    expect(told.length).toBeLessThanOrEqual(most);
  });

  test("locking and unlocking can't get past it", async () => {
    const { ana, told } = await publicRoom();
    for (let i = 0; i < 400; i++) {
      ana.manage({ locked: i % 2 === 0 });
      await pass(5000);
    }
    const added = told.filter((t) => t !== "removed").length;
    expect(added).toBeLessThanOrEqual(LIST_BURST + (400 * 5000) / LIST_REFILL + 1);
    expect(told.length - added).toBeLessThanOrEqual(added);
  });
});

describe("text among strangers", () => {
  test("text that isn't allowed doesn't reach anyone, in any way", async () => {
    const { rooms, ana, host } = await publicRoom();
    const ben = rooms.client();
    ben.id = "rude id";
    await ben.join(ana.code, "rude");
    await pass();
    expect(ana.nameOf(2)).toBe("Player 2");
    expect(ana.idOf(2)).not.toMatch(/rude/);
    ben.share("word", "rude");
    ben.share("x", 4);
    ana.setRoom("word", "rude");
    ana.setRoom("phase", "play");
    ana.give(2, "title", "rude");
    await pass();
    expect([ana.valueOf(2, "word"), ana.valueOf(2, "x")]).toEqual([undefined, 4]);
    expect([ben.roomValue("word"), ben.roomValue("phase")]).toEqual([undefined, "play"]);
    expect(ben.valueOf(2, "title")).toBeUndefined();
    expect(JSON.stringify(host.load())).not.toMatch(/rude/);
    const line = [...rooms.roomOf(ana.code).lines][1]!;
    const heard: unknown[] = [];
    const first = [...rooms.roomOf(ana.code).lines][0]!.connection;
    vi.spyOn(first, "send").mockImplementation(async (message) => void heard.push(message));
    await received(host, line.connection, {
      type: "say",
      messages: [
        { name: "a", value: "rude" },
        { name: "b", value: "hi" },
      ],
    });
    expect(heard).toEqual([{ type: "said", from: 2, messages: [{ name: "b", value: "hi" }] }]);
  });

  test("a private room passes text on as before", async () => {
    const { rooms } = table();
    const [ana, ben] = [rooms.client(), rooms.client()];
    await ana.create("Ana");
    await ben.join(ana.code, "Ben");
    ana.setRoom("word", "rude");
    await pass();
    expect(ben.roomValue("word")).toBe("rude");
  });
});
