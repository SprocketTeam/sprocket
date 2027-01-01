import { registerExtension } from "@sprocket/lang";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { fakeRooms } from "../../../packages/multiplayer/tests/rooms.ts";
import { cloudBlocks, setUsername } from "../src/cloud/blocks.ts";
import { createNetworking } from "../src/networking/extension.ts";
import { urlParams } from "../src/player/link.ts";
import { expandTree } from "../src/project/instances.ts";
import { allNodes } from "../src/project/model.ts";
import { AppSession } from "../src/project/session.ts";
import { TEMPLATES } from "../src/project/templates.ts";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const FRAME = 1000 / 60;

function newGame(open: Parameters<typeof createNetworking>[0], link?: string) {
  const { extension, room } = createNetworking(open);
  const held = new Set<string>();
  const lines: string[] = [];
  const copied: string[] = [];
  const project = TEMPLATES.find((t) => t.id === "star-rush")!.make();
  registerExtension(cloudBlocks);
  const mine = () => registerExtension(extension);
  mine();
  const session = new AppSession(project, {
    print: (_node, _script, text) => lines.push(text),
    error: (_node, _script, message) => lines.push(`error: ${message}`),
    info: (message) => lines.push(`info: ${message}`),
    keyDown: (key) => held.has(key),
    copyText: (text) => copied.push(text),
    urlParams: urlParams(new URLSearchParams(link && new URL(link).search)),
    projectLink: (values) =>
      link ? `${new URL("?", link).href}${new URLSearchParams(values).toString()}` : "",
  });
  expect(session.problems).toEqual([]);
  expect(session.run()).toBe(true);
  const id = (name: string) =>
    allNodes(expandTree(project, session.tree).root).find((n) => n.name === name)?.id ??
    session.idOf(name);
  return {
    room,
    extension,
    session,
    held,
    lines,
    copied,
    id,
    // There's one registry of blocks, so each game's blocks are put in before it runs.
    tick: () => {
      mine();
      session.tick(1 / 60);
    },
    press: (name: string) => {
      mine();
      session.press(name, "", id(name)!);
    },
    type: (name: string, value: string) => session.setProp(id(name)!, "value", value),
    prop: (name: string, prop: string) => session.prop(id(name)!, prop),
    /** The spawned copy of Player with this number, or nothing. */
    player: (n: number) =>
      session.runtimes.find((r) => r.node.name === "Player" && r.runtime.readGlobal("player") === n)
        ?.node.id,
    /** The player numbers in the results, from the top. */
    ranking: () =>
      session.runtimes
        .filter((r) => r.node.name === "PlayerScore" && r.runtime.readGlobal("named"))
        .map((r) => r.runtime.readGlobal("player")),
    scene: () => session.playing?.name,
  };
}

type Game = ReturnType<typeof newGame>;

/** One game per player, all in the same made-up rooms server. */
function table() {
  const rooms = fakeRooms();
  const games: Game[] = [];

  const play = async (seconds: number) => {
    for (let i = 0; i < seconds * 60; i++) {
      for (const g of games) g.tick();
      await vi.advanceTimersByTimeAsync(FRAME);
    }
  };
  const enter = async (name: string, code?: string, link?: string) => {
    const g = newGame(rooms.open, link);
    games.push(g);
    g.tick();
    g.type("NameInput", name);
    if (code) g.type("CodeInput", code);
    g.press(code ? "JoinButton" : "CreateButton");
    // Alone, so what waits for the room carries on with this game's blocks.
    await vi.advanceTimersByTimeAsync(50);
    await play(0.3);
    return g;
  };
  const two = async () => {
    const ana = await enter("Ana");
    const ben = await enter("Ben", ana.room.code);
    return { ana, ben };
  };
  /** Opens the game from a link, which doesn't press anything. */
  const visit = async (link: string) => {
    const g = newGame(rooms.open, link);
    games.push(g);
    await play(0.1);
    return g;
  };
  const quit = (g: Game) => void games.splice(games.indexOf(g), 1);
  return { rooms, play, enter, two, visit, quit };
}

const coin = (g: Game, n: number) => ({
  x: Number(g.room.roomValue(`coin${n} x`)),
  y: Number(g.room.roomValue(`coin${n} y`)),
});

/** Puts this game's player on a coin, as if they had run there. */
function standOn(g: Game, n: number) {
  const { x, y } = coin(g, n);
  g.session.setProp(g.player(g.room.me)!, "x", x);
  g.session.setProp(g.player(g.room.me)!, "y", y);
}

const where = (g: Game, n: number) =>
  ["x", "y"].map((prop) => Math.round(Number(g.session.prop(g.player(n)!, prop))));

const score = (g: Game, player: number) => Number(g.room.valueOf(player, "score") ?? 0);
const total = (g: Game) => score(g, 1) + score(g, 2);

describe("the multiplayer template", { timeout: 30_000 }, () => {
  test("a room is made, someone joins with its code, and both see the lobby", async () => {
    const { two } = table();
    const { ana, ben } = await two();
    expect([ana.scene(), ben.scene()]).toEqual(["Game", "Game"]);
    expect(ana.prop("RoomCode", "text")).toBe(ana.room.code);
    expect(ana.prop("LobbyText", "text")).toBe("2 players are here.");
    expect(ben.prop("LobbyText", "text")).toBe("Waiting for Ana to start.");
    expect([ana.prop("StartButton", "visible"), ben.prop("StartButton", "visible")]).toEqual([
      true,
      false,
    ]);
    expect(ana.prop("Lobby", "visible")).toBe(true);
    expect([1, 2, 3].map((n) => ana.player(n) !== undefined)).toEqual([true, true, false]);
    expect([...ana.lines, ...ben.lines]).toEqual([]);
  });

  test("the name starts as the one on the player's account", () => {
    setUsername(() => "ana");
    const g = newGame(fakeRooms().open);
    g.tick();
    expect(g.prop("NameInput", "value")).toBe("ana");
    setUsername(() => "");
  });

  test("a wrong code stays on the menu and says why", async () => {
    const { enter } = table();
    const lost = await enter("Cy", "ZZZZZ");
    expect(lost.scene()).toBe("Menu");
    expect(lost.prop("Status", "text")).toBe("There's no room with that code.");
  });

  test("moving on one screen moves the player on the other, and stays inside", async () => {
    const { two, play } = table();
    const { ana, ben } = await two();
    ben.held.add("ArrowLeft").add("ArrowUp");
    await play(3);
    ben.held.clear();
    await play(1);
    expect(where(ben, 2)).toEqual([44, 92]);
    expect(where(ana, 2)).toEqual([44, 92]);
  });

  test("a round counts down, scores coins the same for everyone, and ends", async () => {
    const { two, play } = table();
    const { ana, ben } = await two();
    ana.press("StartButton");
    await play(1);
    expect([ana.prop("CountText", "visible"), ben.prop("CountText", "visible")]).toEqual([
      true,
      true,
    ]);
    await play(3);
    expect([ana.prop("TimeText", "visible"), ben.prop("TimeText", "visible")]).toEqual([
      true,
      true,
    ]);
    const before = score(ana, 2);
    standOn(ben, 6);
    await play(0.5);
    expect(score(ana, 2)).toBeGreaterThanOrEqual(before + 3);
    expect(score(ben, 2)).toBe(score(ana, 2));
    await play(60);
    expect([ana.room.roomValue("phase"), ben.room.roomValue("phase")]).toEqual([
      "results",
      "results",
    ]);
    expect([ana.prop("Results", "visible"), ben.prop("Results", "visible")]).toEqual([true, true]);
    expect(ben.prop("ResultsTitle", "text")).toBe(ana.prop("ResultsTitle", "text"));
    expect(ben.prop("BestText", "text")).toBe(`New best: ${score(ben, 2)}`);
    expect(ben.ranking()).toEqual([1, 2].sort((a, b) => score(ben, b) - score(ben, a)));
    ana.press("PlayAgainButton");
    await play(4);
    expect(ben.room.roomValue("phase")).toBe("play");
    expect([...ana.lines, ...ben.lines]).toEqual([]);
  });

  test("when the host leaves mid-round, the round carries on with the next host", async () => {
    const { two, play } = table();
    const { ana, ben } = await two();
    ana.press("StartButton");
    await play(4);
    standOn(ben, 6);
    await play(0.5);
    const kept = score(ben, 2);
    expect(kept).toBeGreaterThanOrEqual(3);
    ana.press("LeaveButton");
    await play(0.5);
    expect(ana.scene()).toBe("Menu");
    expect(ben.room.isHost).toBe(true);
    expect(score(ben, 2)).toBeGreaterThanOrEqual(kept);
    const now = score(ben, 2);
    standOn(ben, 6);
    await play(0.5);
    expect(score(ben, 2)).toBeGreaterThanOrEqual(now + 3);
    await play(60);
    expect(ben.room.roomValue("phase")).toBe("results");
    expect(ben.prop("ResultsTitle", "text")).toBe("Ben wins!");
  });

  test("a host who loses the network can't finish the round alone and win it", async () => {
    const { rooms, play, two } = table();
    const { ana, ben } = await two();
    ana.press("StartButton");
    await play(4);
    rooms.cutOldest(ana.room.code);
    rooms.down.now = true;
    ana.room.networkLost();
    await play(2);
    const before = score(ana, 1);
    standOn(ana, 1);
    await play(1);
    expect(score(ana, 1)).toBe(before);
    ana.room.retryFor = 300;
    vi.setSystemTime(Date.now() + 70_000);
    await vi.advanceTimersByTimeAsync(70_000);
    await play(1);
    expect(ana.room.status).toBe("reconnecting");
    expect(ana.room.roomValue("phase")).toBe("play");
    expect(ana.prop("Results", "visible")).toBe(false);
    expect(ben.room.roomValue("phase")).toBe("results");
  });

  test("everyone dropping at once comes back to the same round and scores", async () => {
    const { rooms, two, play } = table();
    const { ana, ben } = await two();
    ana.press("StartButton");
    await play(4);
    standOn(ana, 6);
    standOn(ben, 1);
    await play(0.5);
    const before = total(ana);
    rooms.dropAll(ana.room.code);
    await play(0.1);
    expect(ana.prop("Reconnecting", "visible")).toBe(true);
    await play(3);
    expect(ana.prop("Reconnecting", "visible")).toBe(false);
    expect([ana.room.me, ben.room.me]).toEqual([1, 2]);
    expect(ben.room.roomValue("phase")).toBe("play");
    expect(total(ben)).toBeGreaterThanOrEqual(before);
    expect(total(ben)).toBe(total(ana));
  });

  test("losing the connection for good goes back to the menu and says so", async () => {
    const { rooms, enter, play } = table();
    const ana = await enter("Ana");
    rooms.down.now = true;
    rooms.dropAll(ana.room.code);
    await play(75);
    expect(ana.scene()).toBe("Menu");
    expect(ana.prop("Status", "text")).toBe("Lost the connection to the room.");
  });

  test("stopping the app leaves the room", async () => {
    const { rooms, two, play, quit } = table();
    const { ana, ben } = await two();
    ben.extension.stopped!();
    quit(ben);
    await play(0.2);
    expect(ana.player(2)).toBeUndefined();
    expect(rooms.roomOf(ana.room.code).lines.size).toBe(1);
  });

  test("both players keep moving after they take coins, also through a reconnect", async () => {
    const { rooms, two, play } = table();
    const { ana, ben } = await two();
    ana.press("StartButton");
    await play(4);
    for (const g of [ana, ben]) {
      for (const drop of [false, true]) {
        const before = score(g, g.room.me);
        standOn(g, 6);
        await play(0.4);
        expect(score(g, g.room.me)).toBeGreaterThan(before);
        if (drop) rooms.dropAll(g.room.code);
        g.session.setProp(g.player(g.room.me)!, "x", 100);
        g.held.add("ArrowRight");
        await play(1);
        g.held.clear();
        expect(where(g, g.room.me)[0]).toBeGreaterThan(200);
        if (drop) await play(2);
      }
    }
  });

  test("someone joining midway plays on in the same round, with no points yet", async () => {
    // Every coin is in the middle, away from where Cy comes in.
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const { enter, play } = table();
    const ana = await enter("Ana");
    ana.press("StartButton");
    await play(4);
    standOn(ana, 6);
    await play(0.5);
    const cy = await enter("Cy", ana.room.code);
    expect(cy.prop("Lobby", "visible")).toBe(false);
    expect(cy.prop("TimeText", "visible")).toBe(true);
    expect(score(cy, 1)).toBeGreaterThanOrEqual(3);
    expect(score(cy, 2)).toBe(0);
    standOn(cy, 6);
    await play(0.5);
    expect(score(ana, 2)).toBeGreaterThanOrEqual(3);
  });

  test("the menu in a room holds the player still while the game goes on", async () => {
    const { enter, play } = table();
    const ana = await enter("Ana");
    ana.press("StartButton");
    await play(4);
    ana.press("MenuButton");
    expect(ana.prop("GameMenu", "visible")).toBe(true);
    expect(ana.prop("MenuCode", "text")).toBe(`Room code: ${ana.room.code}`);
    const before = where(ana, 1);
    ana.held.add("ArrowRight");
    await play(0.5);
    expect(where(ana, 1)).toEqual(before);
    ana.press("ResumeButton");
    await play(0.5);
    expect(where(ana, 1)[0]).toBeGreaterThan(before[0]!);
    expect(ana.room.roomValue("phase")).toBe("play");
  });

  test("Copy code copies the room's code, and a link in the studio isn't offered", async () => {
    const { two, play } = table();
    const { ana, ben } = await two();
    expect(ana.prop("CopyButton", "text")).toBe("");
    expect(ben.prop("CopyButton", "text")).toBe("Copy code");
    ana.held.add("Alt");
    await play(0.1);
    expect(ana.prop("CopyButton", "alt")).toBe("Copy code");
    ana.press("CopyButton");
    await play(0.1);
    expect(ana.copied).toEqual([ana.room.code]);
    expect(ana.prop("CopyButton", "alt")).toBe("Copied");
    await play(2);
    expect(ana.prop("CopyButton", "alt")).toBe("Copy code");
  });

  test("while Alt is held it copies a link, which fills in the room and joins it once", async () => {
    const { enter, visit, play } = table();
    const ana = await enter("Ana", undefined, "https://example.com/game");
    ana.held.add("Alt");
    await play(0.1);
    expect(ana.prop("CopyButton", "icon")).toBe("links-line");
    expect(ana.prop("CopyButton", "alt")).toBe("Copy link");
    ana.press("CopyButton");
    ana.held.clear();
    await play(2);
    expect(ana.prop("CopyButton", "icon")).toBe("file-copy-line");
    const [link] = ana.copied;
    expect(link).toBe(`https://example.com/game?room=${ana.room.code}`);

    const ben = await visit(link!);
    expect(ben.prop("CodeInput", "value")).toBe(ana.room.code);
    expect(ben.prop("NameInput", "hasFocus")).toBe(true);
    ben.type("NameInput", "Ben");
    ben.session.emit("NameInput", "submitted", ["Ben"], "", ben.id("NameInput")!);
    await play(0.5);
    expect(ben.room.code).toBe(ana.room.code);
    expect(ben.scene()).toBe("Game");
    ben.press("LeaveButton");
    await play(0.5);
    expect(ben.scene()).toBe("Menu");
    expect(ben.prop("CodeInput", "value")).toBe("");
    expect([...ana.lines, ...ben.lines]).toEqual([]);
  });
});
