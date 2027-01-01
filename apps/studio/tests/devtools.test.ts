import {
  b,
  parsePanelView,
  parseSandboxMessage,
  type ExtensionApi,
  type PanelNode,
  type PanelView,
} from "@sprocket/lang";
import { RoomClient } from "@sprocket/multiplayer";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { fakeRooms } from "../../../packages/multiplayer/tests/rooms.ts";
import { localMatch } from "@sprocket/multiplayer/match";
import { layOut } from "../src/extensions/graphLayout.ts";
import { CONNECTIONS, inspect, TRAFFIC } from "../src/networking/inspect.ts";
import { Monitor, THIS_PAGE } from "../src/networking/monitor.ts";
import { WebClient } from "../src/networking/web.ts";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const pass = (ms = 200) => vi.advanceTimersByTimeAsync(ms);

/** Networking's side of Devtools, with the panels it drew. Every view goes through the host's check. */
function devtools() {
  const rooms = fakeRooms();
  const monitor = new Monitor();
  const room = new RoomClient(monitor.watch(rooms.open));
  const web = new WebClient(() => {}, monitor);
  const views: Record<string, PanelView> = {};
  const handlers: Record<string, (action: string) => void> = {};
  const opens: Record<string, () => void> = {};
  const closes: Record<string, () => void> = {};
  const status: { visible?: boolean; text?: string } = {};
  const online: boolean[] = [];
  let draws = 0;
  const stop = inspect(
    {
      panels: {
        render: (id: string, view: PanelView) => {
          draws++;
          const parsed = parsePanelView(structuredClone(view));
          expect(parsed).toEqual(view);
          views[id] = parsed!;
        },
        reveal: () => {},
        onOpen: (id: string, f: () => void) => void (opens[id] = f),
        onClose: (id: string, f: () => void) => void (closes[id] = f),
        onAction: (id: string, f: (action: string) => void) => void (handlers[id] = f),
      },
      statusBar: { update: (_: string, update: object) => void Object.assign(status, update) },
      commands: { register: () => {} },
    } as unknown as ExtensionApi,
    { room, web, monitor },
    (now) => online.push(now),
  );
  const part = <T extends PanelNode["type"]>(id: string, type: T) =>
    (views[id] as PanelNode[]).find((n) => n.type === type) as Extract<PanelNode, { type: T }>;
  return {
    rooms,
    monitor,
    room,
    web,
    views,
    opens,
    closes,
    status,
    online,
    part,
    act: (action: string) => handlers[CONNECTIONS]!(action),
    draws: () => draws,
    stop,
  };
}

describe("Networking's Devtools tabs", () => {
  test("show the room, and never the secret behind a player ID", async () => {
    const t = devtools();
    t.opens[CONNECTIONS]!();
    t.opens[TRAFFIC]!();
    t.room.id = "ana";
    const spy = vi.spyOn(JSON, "stringify");
    await t.room.create("Ana");
    const join = spy.mock.results.map((r) => String(r.value)).find((s) => s.includes('"join"'))!;
    spy.mockRestore();
    const { session } = JSON.parse(join) as { session: string };
    const ben = new RoomClient(t.rooms.open);
    await ben.join(t.room.code, "Ben");
    t.room.setRoom("phase", "play");
    for (let i = 0; i < 20; i++) {
      ben.share("x", i);
      await pass(100);
    }
    await pass(1000);
    const graph = t.part(CONNECTIONS, "graph");
    expect(graph.nodes.map((n) => n.label)).toEqual(["Ana", "Sprocket rooms", "Ben"]);
    expect(graph.links).toHaveLength(2);
    const log = t.part(TRAFFIC, "log").items;
    const moved = log.find((i) => i.text === "Player 2 shared x")!;
    expect(moved.way).toBe("in");
    expect(moved.count).toBeGreaterThan(10);
    expect(log.some((i) => i.text === "Set the room's phase")).toBe(true);
    expect(session.length).toBeGreaterThan(20);
    expect(JSON.stringify([t.views, t.monitor.traffic])).not.toContain(session);
  });

  test("in a match, the server is the one in charge, and no player is the host", async () => {
    const t = devtools();
    const program = b.program({
      scripts: [
        b.onExt("sprocket.networking", "onPlayerJoin", {}, [
          b.ext("sprocket.networking", "setPlayerValue", {}, [
            b.text("score"),
            b.extValue("sprocket.networking", "changedPlayer"),
            b.num(7),
          ]),
          b.ext("sprocket.networking", "sendMessage", {}, [b.text("hi"), b.num(1)]),
        ]),
      ],
    });
    const local = localMatch([{ name: "Match", program }]);
    t.opens[CONNECTIONS]!();
    t.opens[TRAFFIC]!();
    const joined = t.room.joinMatch("Ana", {
      open: () => t.monitor.watch(local.open)("1", "", THIS_PAGE),
    });
    await pass(1000);
    await joined;
    const drawn = JSON.stringify(t.views);
    expect(t.part(CONNECTIONS, "graph").nodes.find((n) => n.id === "server")).toMatchObject({
      label: "Match server",
      detail: "Match 1, in charge",
      icon: "star",
    });
    expect(drawn).toContain("Join match");
    expect(drawn).toContain("Server set players' score");
    expect(drawn).toContain("Server sent message hi");
    expect(drawn).not.toMatch(/host/i);
    t.room.leave();
    local.stop();
    t.stop();
  });

  test("Go Offline drops the room and Go Online brings it back with the same player", async () => {
    const t = devtools();
    t.opens[CONNECTIONS]!();
    const ben = new RoomClient(t.rooms.open);
    await ben.create("Ben");
    await t.room.join(ben.code, "Ana");
    t.act("offline");
    expect(t.room.status).toBe("reconnecting");
    expect(t.status).toMatchObject({ visible: true, text: "Offline" });
    await pass(5000);
    expect(t.room.status).toBe("reconnecting");
    vi.stubGlobal("fetch", () => {
      throw new Error("Asked for something while offline");
    });
    expect(await t.web.request("https://example.com")).toBe("");
    expect(t.web.problem).toMatch(/Devtools/);
    t.act("offline");
    await pass(6000);
    expect(t.room.status).toBe("in");
    expect(t.room.me).toBe(2);
    expect(t.status.visible).toBe(false);
    expect(t.online).toEqual([false, true]);
  });

  test("turning the tools off ends the bad connection", async () => {
    const t = devtools();
    const ben = new RoomClient(t.rooms.open);
    await ben.create("Ben");
    await t.room.join(ben.code, "Ana");
    t.act("lag:1000");
    t.act("offline");
    expect(t.room.status).toBe("reconnecting");
    t.stop();
    await pass(6000);
    expect(t.room.status).toBe("in");
    expect(t.online).toEqual([false, true]);
    expect([t.monitor.on, t.monitor.lag, t.monitor.traffic.length]).toEqual([false, 0, 0]);
  });

  test("a delay slows both ways and keeps messages in order, also when it's taken off", async () => {
    const t = devtools();
    const got: unknown[] = [];
    const ben = new RoomClient(
      t.rooms.open,
      (e) => void (e.type === "message" && got.push(e.value)),
    );
    await ben.create("Ben");
    await t.room.join(ben.code, "Ana");
    t.act("lag:1000");
    t.room.say("n", 1);
    await pass(100);
    expect(got).toEqual([]);
    t.act("lag:0");
    t.room.say("n", 2);
    await pass(200);
    expect(got).toEqual([]);
    await pass(500);
    expect(got).toEqual([1, 2]);
    t.act("lag:7");
    expect(t.monitor.lag).toBe(0);
  });

  test("draws a few times a second while open, and not at all once closed", async () => {
    const t = devtools();
    const ben = new RoomClient(t.rooms.open);
    await ben.create("Ben");
    await t.room.join(ben.code, "Ana");
    const share = async () => {
      for (let i = 0; i < 40; i++) {
        ben.share("x", Math.random());
        await pass(50);
      }
      await pass(2000);
    };
    await share();
    expect(t.draws()).toBe(0);
    t.opens[TRAFFIC]!();
    await share();
    expect(t.draws()).toBeGreaterThan(4);
    expect(t.draws()).toBeLessThan(14);
    const before = t.draws();
    t.closes[TRAFFIC]!();
    await share();
    expect(t.draws()).toBe(before);
  });

  test("a big room still fits in a panel", async () => {
    const rooms = fakeRooms({ players: 300, keepPlace: 10, keepRoom: 10 });
    const monitor = new Monitor();
    const room = new RoomClient(monitor.watch(rooms.open));
    await room.create("Ana");
    await Promise.all(
      Array.from({ length: 199 }, (_, i) => new RoomClient(rooms.open).join(room.code, `P${i}`)),
    );
    await pass(500);
    const { connectionsView } = await import("../src/networking/inspect.ts");
    const view = connectionsView({ room, monitor, web: new WebClient() });
    expect(parsePanelView(structuredClone(view))).toEqual(view);
    const graph = view.find((n) => n.type === "graph")!;
    expect(graph.nodes.at(-1)!.label).toBe("175 more players");
  });

  test("keep nothing without Devtools, like in an exported page", async () => {
    const rooms = fakeRooms();
    const monitor = new Monitor();
    const room = new RoomClient(monitor.watch(rooms.open));
    await room.create("Ana");
    room.share("x", 1);
    await pass();
    expect(monitor.traffic).toEqual([]);
    expect(monitor.sent).toBe(0);
  });
});

describe("Logs", () => {
  test("hold what extensions wrote and did, but not what happens all the time", async () => {
    const { addLog, clearLogs } = await import("../src/extensions/logs.ts");
    const { record } = await import("../src/extensions/activity.ts");
    const { allLogs } = await import("../src/extensions/logs.ts");
    clearLogs();
    record("a.b", { action: "Opened panel", outcome: "info" }, { quiet: true });
    record("a.b", { action: "Tried to save", outcome: "blocked" }, { quiet: true });
    record("a.b", { action: "Downloaded", outcome: "allowed" });
    addLog("a.b", "Hello", "info");
    addLog("a.b", "Hello", "info");
    addLog("c.d", "Hello", "error");
    await pass();
    expect(allLogs().map((l) => [l.extension, l.text, l.level, l.count])).toEqual([
      ["c.d", "Hello", "error", 1],
      ["a.b", "Hello", "info", 2],
      ["a.b", "Downloaded", "info", 1],
      ["a.b", "Tried to save", "blocked", 1],
    ]);
  });

  test("take text from an extension, cut short", () => {
    expect(parseSandboxMessage({ type: "log", text: "x".repeat(900), level: "loud" })).toEqual({
      type: "log",
      text: "x".repeat(500),
      level: "info",
    });
    expect(parseSandboxMessage({ type: "log", text: 5 })).toBeUndefined();
  });
});

describe("panel parts", () => {
  test("turn down what the studio can't draw", () => {
    for (const bad of [
      { type: "graph", label: "x", nodes: [{ id: "a", label: "A", column: 1e9 }], links: [] },
      { type: "row", parts: [{ type: "row", parts: [] }] },
      { type: "select", label: "x", action: "a", value: "1", options: [] },
      { type: "log", items: Array.from({ length: 501 }, () => ({ text: "x" })) },
    ])
      expect(parsePanelView([bad]), JSON.stringify(bad).slice(0, 80)).toBeUndefined();
    expect(parsePanelView([{ type: "log", items: [{ text: "x", time: 1e300 }] }])).toEqual([
      { type: "log", items: [{ text: "x" }] },
    ]);
  });

  test("a graph skips empty columns and links to nothing", () => {
    const graph = layOut(
      [
        { id: "a", label: "A", column: 1 },
        { id: "b", label: "B", column: 5 },
        { id: "c", label: "C", column: 5 },
      ],
      [
        { from: "b", to: "a" },
        { from: "a", to: "gone" },
      ],
    );
    expect(new Set(graph.nodes.map((n) => n.x)).size).toBe(2);
    expect(graph.links).toHaveLength(1);
    expect(graph.nodes.every((n) => n.y >= 0 && n.y < graph.height)).toBe(true);
  });
});
