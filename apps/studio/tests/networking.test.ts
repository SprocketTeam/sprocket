import {
  b,
  check,
  parseTypeScript,
  printTypeScript,
  registerExtension,
  unregisterExtension,
  type Extension,
} from "@sprocket/lang";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import type { Shared } from "@sprocket/multiplayer";
import { fakeRooms } from "../../../packages/multiplayer/tests/rooms.ts";
import { completionsAt, setEnabledExtensions } from "../src/blocks/completion.ts";
import { createNetworking } from "../src/networking/extension.ts";
import { NETWORKING } from "../src/networking/ids.ts";
import { setLocalMatch } from "../src/networking/matchPlace.ts";
import { jsonValue, WebClient } from "../src/networking/web.ts";
import {
  autoloads,
  createNode,
  fileNode,
  findFile,
  mainFile,
  sceneInfo,
  serverFiles,
  type Project,
} from "../src/project/model.ts";
import { store } from "../src/project/store.ts";
import { oneScene } from "./project.ts";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const pass = (ms = 200) => vi.advanceTimersByTimeAsync(ms);

const run = (extension: Extension, opcode: string, ...args: (string | number | boolean)[]) =>
  extension.behaviors[opcode]!.run!({ args } as never) as Shared | undefined;

describe("room messages", () => {
  async function table() {
    const rooms = fakeRooms();
    const [ana, ben, cy] = [0, 1, 2].map(() => createNetworking(rooms.open));
    await ana!.room.create("Ana");
    await ben!.room.join(ana!.room.code, "Ben");
    await cy!.room.join(ana!.room.code, "Cy");
    await pass();
    return { ana: ana!, ben: ben!, cy: cy! };
  }

  test("reach everyone else or one player, in order, with who sent them", async () => {
    const { ana, ben, cy } = await table();
    const heard: string[] = [];
    for (const [who, { extension }] of Object.entries({ ana, ben, cy })) {
      const start = () =>
        void heard.push(
          `${who} ${String(run(extension, "messageFrom"))} ${String(run(extension, "messageValue", 0))}`,
        );
      // Listening on two copies of the game still runs the script once.
      extension.behaviors.onMessage!.listen!({ NAME: "hit" }, start);
      extension.behaviors.onMessage!.listen!({ NAME: "hit" }, start);
    }
    run(ana.extension, "sendMessage", "hit", 1);
    run(ana.extension, "sendMessageTo", "hit", 2, 3);
    run(ana.extension, "sendMessage", "other", 9);
    await pass();
    expect(heard.toSorted()).toEqual(["ben 1 1", "cy 1 1", "cy 1 2"]);
  });

  test("joining and leaving start their hats", async () => {
    const { ana, ben } = await table();
    const left: unknown[] = [];
    const stop = ana.extension.behaviors.onPlayerLeave!.listen!({}, () =>
      left.push(run(ana.extension, "changedPlayer")),
    );
    ben.room.leave();
    await pass();
    expect(left).toEqual([2]);
    stop();
  });
});

test("a room server is kept until the app stops, and never one of Sprocket's", async () => {
  const opened: string[] = [];
  const rooms = fakeRooms({ players: 50, keepPlace: 1000, keepRoom: 1000 });
  const { extension, room } = createNetworking((code, server) => {
    opened.push(server);
    return rooms.open(code);
  });
  run(extension, "setRoomServer", " ws://localhost:3004/ ");
  run(extension, "createRoomWithCode", "class 4b", "Ana");
  await pass();
  run(extension, "setRoomSize", 40);
  await pass();
  expect(run(extension, "roomCode")).toBe("CLASS-4B");
  expect(JSON.parse(rooms.roomOf("CLASS-4B").record!).size).toBe(40);
  for (const bad of ["localhost:3004", "https://example.com", "wss://studio.sprocket.ethen.net"]) {
    run(extension, "setRoomServer", bad);
    run(extension, "createRoom", "Ana");
    expect(room.problem).toMatch(/room server's address/);
  }
  extension.stopped!();
  run(extension, "createRoom", "Ana");
  expect(opened).toEqual(["ws://localhost:3004", ""]);
});

test("a room value can come with what to use until there is one", async () => {
  const { room, extension } = createNetworking(fakeRooms().open);
  await room.create("Ana");
  expect(run(extension, "roomValueAlone", "round")).toBe("");
  expect(run(extension, "roomValue", "round", 1)).toBe(1);
  run(extension, "setRoomValue", "round", 3);
  expect(run(extension, "roomValueAlone", "round")).toBe(3);
});

describe("web requests", () => {
  test("give the text back, and never send the player's cookies", async () => {
    const fetched = vi.fn(async () => new Response("hi"));
    vi.stubGlobal("fetch", fetched);
    const web = new WebClient();
    expect(await web.request("https://example.com/a", '{"a":1}')).toBe("hi");
    expect([web.status, web.problem]).toEqual([200, ""]);
    expect(fetched).toHaveBeenCalledWith(
      new URL("https://example.com/a"),
      expect.objectContaining({
        credentials: "omit",
        method: "POST",
        headers: { "Content-Type": "application/json" },
      }),
    );
  });

  test("say what went wrong instead of stopping the script", async () => {
    vi.stubGlobal("fetch", async () => new Response("gone", { status: 404 }));
    const web = new WebClient();
    expect(await web.request("https://example.com")).toBe("gone");
    expect([web.status, web.problem]).toEqual([404, "The site answered with an error (404)."]);
    for (const url of ["", "example.com", "file:///etc/hosts", "javascript:1", "/api/me"]) {
      expect(await web.request(url)).toBe("");
      expect(web.problem).toMatch(/isn't a web address/);
    }
    vi.stubGlobal("fetch", async () => new Response("x".repeat(1_000_001)));
    expect(await web.request("https://example.com")).toBe("");
    expect(web.problem).toBe("The answer is too long.");
    vi.stubGlobal("fetch", () => Promise.reject(new TypeError("Failed to fetch")));
    expect(await web.request("https://example.com")).toBe("");
    expect(web.status).toBe(0);
  });

  test("stop waiting when a site never answers", async () => {
    vi.stubGlobal(
      "fetch",
      (_url: URL, { signal }: RequestInit) =>
        new Promise((_, reject) => signal!.addEventListener("abort", () => reject(signal!.reason))),
    );
    const web = new WebClient();
    const answer = web.request("https://example.com");
    await pass(15_000);
    expect(await answer).toBe("");
    expect(web.problem).toBe("The site took too long to answer.");
  });

  test("a cancelled request stops, and leaves no problem behind", async () => {
    let sent: AbortSignal | undefined;
    vi.stubGlobal("fetch", (_url: URL, { signal }: RequestInit) => {
      sent = signal!;
      return new Promise((_, reject) =>
        signal!.addEventListener("abort", () => reject(signal!.reason)),
      );
    });
    const web = new WebClient();
    const cancel = new AbortController();
    const answer = web.request("https://example.com", undefined, cancel.signal);
    cancel.abort();
    expect(await answer).toBe("");
    expect(sent!.aborted).toBe(true);
    expect([web.status, web.problem]).toEqual([0, ""]);
  });
});

describe("a connection", () => {
  class FakeSocket {
    static OPEN = 1;
    static all: FakeSocket[] = [];
    readyState = 0;
    bufferedAmount = 0;
    sent: string[] = [];
    onopen?: () => void;
    onclose?: () => void;
    onmessage?: (event: { data: unknown }) => void;
    constructor(readonly url: URL) {
      FakeSocket.all.push(this);
    }
    open() {
      this.readyState = 1;
      this.onopen?.();
    }
    send(text: string) {
      this.sent.push(text);
    }
    close() {
      if (this.readyState === 3) return;
      this.readyState = 3;
      this.onclose?.();
    }
  }
  beforeEach(() => {
    FakeSocket.all = [];
    vi.stubGlobal("WebSocket", FakeSocket);
  });

  test("sends, hears, and tells when the server ends it", async () => {
    const events: string[] = [];
    const web = new WebClient((e) => events.push(e));
    const opening = web.connect("wss://example.com");
    const [socket] = FakeSocket.all;
    socket!.open();
    await opening;
    web.send("hello");
    expect(socket!.sent).toEqual(["hello"]);
    socket!.onmessage!({ data: "hi" });
    expect(web.message).toBe("hi");
    socket!.close();
    expect(events).toEqual(["message", "closed"]);
    expect([web.connected, web.connectionProblem]).toEqual([false, "The connection closed."]);
  });

  test("gives up on a server that doesn't answer, and never waits forever", async () => {
    const events: string[] = [];
    const web = new WebClient((e) => events.push(e));
    const slow = web.connect("wss://example.com");
    await pass(8000);
    await slow;
    expect(web.connectionProblem).toBe("Couldn't connect.");
    const replaced = web.connect("wss://example.com");
    web.stop();
    await replaced;
    expect(events).toEqual([]);
  });

  test("can't reach Sprocket's own servers", async () => {
    const web = new WebClient();
    await web.connect("wss://studio.sprocket.ethen.net/x");
    await web.connect("wss://sprocket.ethen.net");
    expect(FakeSocket.all).toEqual([]);
    expect(web.connectionProblem).toMatch(/Sprocket's own/);
  });
});

test("a JSON value is found by its path, only with the right type", () => {
  const json = '{"player":{"items":[{"name":"key"}],"hp":3}}';
  expect(jsonValue(json, "player.items.0.name", "")).toBe("key");
  expect(jsonValue(json, "player.hp", 0)).toBe(3);
  expect(jsonValue(json, "player.hp", "none")).toBe("none");
  expect(jsonValue(json, "player.items", "")).toBe('[{"name":"key"}]');
  expect(jsonValue(json, "__proto__.x", 1)).toBe(1);
  expect(jsonValue("not json", "a", 5)).toBe(5);
});

test("every block has a heading in the Add Block menu, and headings never repeat", () => {
  const { extension } = createNetworking(fakeRooms().open);
  expect(extension.blocks.filter((block) => !block.group)).toEqual([]);
  registerExtension(extension);
  setEnabledExtensions(() => [extension.id]);
  const program = b.program({});
  const { items } = completionsAt(program, check(program), { kind: "top" });
  const headings = items.filter((c) => c.group === "Networking").map((c) => c.subgroup);
  expect(headings.filter((h, i) => h !== headings[i - 1])).toEqual([
    "Web requests",
    "Connections",
    "Rooms",
    "Public rooms",
    "Matches",
    "Players",
    "Host",
    "Values",
    "Messages",
    "Your own server",
    "Dropped players",
  ]);
  setEnabledExtensions(() => []);
  unregisterExtension(extension.id);
});

describe("a match in the studio", () => {
  const N = NETWORKING;
  const program = b.program({
    scripts: [
      b.onExt(N, "onPlayerJoin", {}, [
        b.ext(N, "setPlayerValue", {}, [b.text("score"), b.extValue(N, "changedPlayer"), b.num(7)]),
      ]),
    ],
  });

  test("joins the one in this page, where the server is in charge", async () => {
    const { extension, room } = createNetworking(fakeRooms().open);
    registerExtension(extension);
    const { localMatch } = await import("@sprocket/multiplayer/match");
    setLocalMatch(async () => localMatch([{ name: "Match", program }]));
    void run(extension, "joinMatch", "Ana");
    await pass(500);
    expect(room.problem).toBe("");
    expect([
      run(extension, "inMatch"),
      run(extension, "isHost"),
      run(extension, "hostNumber"),
    ]).toEqual([true, false, 0]);
    expect(run(extension, "playerValue", "score", 1, 0)).toBe(7);
    setLocalMatch(undefined);
    await pass();
    expect(room.inRoom).toBe(false);
    unregisterExtension(N);
  });

  test("says why there isn't one", async () => {
    const { extension, room } = createNetworking(fakeRooms().open);
    void run(extension, "joinMatch", "Ana");
    await pass();
    expect(room.problem).toMatch(/from its link/);
  });
});

describe("a script on the server", () => {
  const ext = (block: string) => b.program({ scripts: [b.onStart([b.ext(NETWORKING, block)])] });
  const project = (program = ext("lockRoom")): Project => ({
    ...oneScene(createNode("Container", "Main")),
    files: [
      { id: "m", name: "Match", program, server: true },
      { id: "s", name: "Stats", program: b.program({}), autoload: true },
    ],
  });

  test("isn't in the player's game, and says so in code", () => {
    const { extension } = createNetworking(fakeRooms().open);
    registerExtension(extension);
    const made = project();
    expect(autoloads(made).map((f) => f.name)).toEqual(["Stats"]);
    expect(serverFiles(made).map((f) => f.name)).toEqual(["Match"]);
    const scene = sceneInfo(made, undefined, fileNode(made.files![0]!));
    expect(Object.keys(scene.nodes)).toEqual([]);
    expect(check(ext("lockRoom"), scene).diagnostics).toEqual([]);
    expect(check(ext("leaveRoom"), scene).diagnostics[0]?.message).toMatch(/runs on the server/);
    const { code } = printTypeScript(ext("lockRoom"), undefined, scene);
    expect(code.startsWith('"use server";\n')).toBe(true);
    const plain = printTypeScript(b.program({ globals: [b.let("a", b.num(1))] }), undefined, scene);
    expect(parseTypeScript(plain.code, { scene })).toMatchObject({ server: true });
    expect(parseTypeScript("let a = 1;", { scene })).toMatchObject({ server: false });
    unregisterExtension(NETWORKING);
  });

  test("is a choice instead of Autoload, and not for the main file or a node's script", () => {
    store.openWorkspace("server-scripts", () => project(b.program({})));
    store.setAutoload("m", true);
    expect(findFile(store.state.project, "m")).not.toHaveProperty("server");
    store.setServer("m", true);
    expect(findFile(store.state.project, "m")).toMatchObject({ server: true });
    expect(findFile(store.state.project, "m")).not.toHaveProperty("autoload");
    store.setMainFile("m");
    expect(mainFile(store.state.project)).toBeUndefined();
  });
});

describe("a child's account", () => {
  test("can't use web requests or connections", async () => {
    const { setLinkRule } = await import("../src/links/rule.ts");
    const asked = vi.fn();
    vi.stubGlobal("fetch", asked);
    setLinkRule({ get: () => "off" });
    try {
      const web = new WebClient();
      expect(await web.request("https://example.org")).toBe("");
      expect(web.problem).toContain("can't use web requests");
      await web.connect("wss://example.org");
      expect(web.connectionProblem).toContain("can't use web requests");
      expect(asked).not.toHaveBeenCalled();
    } finally {
      setLinkRule({ get: () => "unknown" });
      vi.unstubAllGlobals();
    }
  });
});
