import { b, types, type Expr, type Program, type Script, type Stmt } from "@sprocket/lang";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { RoomClient, type RoomEvent } from "../src/client.ts";
import { localMatch, MATCH_LIMITS, readServerFiles } from "../src/match.ts";
import type { ServerFile } from "../src/serverFile.ts";
import type { ClientMessage, Shared } from "../src/protocol.ts";

const N = "sprocket.networking";
const say = (block: string, ...args: Expr[]): Stmt => b.ext(N, block, {}, args);
const get = (block: string, ...args: Expr[]): Expr => b.extValue(N, block, {}, args);
const file = (scripts: Script[], more: Partial<Program> = {}): ServerFile => ({
  name: "Match",
  program: { records: [], globals: [], functions: [], scripts, ...more } as Program,
});

const player = () => b.v("player");
const value = (key: string, otherwise: number) =>
  get("playerValue", b.text(key), player(), b.num(otherwise));

/** Players ask to move; the script moves them, no faster than it allows. */
const game = file([
  b.onStart([say("setRoomValue", b.text("phase"), b.text("play"))]),
  b.onExt(N, "onPlayerJoin", {}, [
    say("setPlayerValue", b.text("x"), get("changedPlayer"), b.num(0)),
    say("setPlayerValue", b.text("coins"), get("changedPlayer"), b.num(0)),
  ]),
  b.everyFrame([
    b.forEach("player", get("playerNumbers"), [
      b.let("move", value("move", 0)),
      b.if(b.op(b.v("move"), ">", b.num(1)), [b.set("move", b.num(1))]),
      b.if(b.op(b.v("move"), "<", b.num(-1)), [b.set("move", b.num(-1))]),
      say(
        "setPlayerValue",
        b.text("x"),
        player(),
        b.op(value("x", 0), "+", b.op(b.v("move"), "*", b.num(5))),
      ),
    ]),
  ]),
  b.onExt(N, "onMessage", { NAME: "grab" }, [
    b.let("player", get("messageFrom")),
    b.if(b.op(value("x", 0), ">=", b.num(50)), [
      say("setPlayerValue", b.text("coins"), player(), b.op(value("coins", 0), "+", b.num(1))),
      say("sendMessage", b.text("grabbed"), player()),
    ]),
  ]),
]);

const all = new WeakMap<RoomClient, RoomEvent[]>();
const heardBy = (client: RoomClient) => all.get(client) ?? [];

let stops: (() => void)[] = [];
beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  for (const stop of stops) stop();
  stops = [];
  vi.useRealTimers();
});

function start(...files: ServerFile[]) {
  const errors: string[] = [];
  const running = localMatch(files, { error: (_, message) => errors.push(message) });
  stops.push(running.stop);
  const join = async (name: string) => {
    const heard: RoomEvent[] = [];
    const client = new RoomClient(running.open, (event) => heard.push(event));
    const joined = client.joinMatch(name, { open: running.open });
    await vi.advanceTimersByTimeAsync(200);
    await joined;
    stops.push(() => client.leave());
    // Its getters stay on its own class, so what it heard goes beside it.
    all.set(client, heard);
    return client;
  };
  /** A player with their own program instead of ours, sending whatever they like. */
  const cheat = async () => {
    const got: string[] = [];
    const socket = running.open();
    socket.onmessage = ({ data }) => void got.push(String(data));
    await vi.advanceTimersByTimeAsync(1);
    const send = (message: ClientMessage) => socket.send(JSON.stringify(message));
    send({
      type: "join",
      protocol: 1,
      name: "Cheat",
      session: crypto.randomUUID(),
      how: "join",
      own: { coins: 999, x: 5000 },
      away: false,
    });
    await vi.advanceTimersByTimeAsync(200);
    return { send, got };
  };
  return { ...running, join, cheat, errors };
}

const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

describe("a match", () => {
  test("nobody is the host, and the server's values reach everyone", async () => {
    const { join, errors } = start(game);
    const ana = await join("Ana");
    const ben = await join("Ben");
    expect([ana.me, ben.me, ana.host, ben.host]).toEqual([1, 2, 0, 0]);
    expect([ana.isHost, ben.isHost, ana.inMatch]).toEqual([false, false, true]);
    expect(ben.roomValue("phase")).toBe("play");
    ana.share("move", 1);
    await wait(600);
    expect(ben.valueOf(1, "x")).toBeGreaterThan(20);
    expect(ben.valueOf(1, "x")).toBe(ana.valueOf(1, "x"));
    expect(heardBy(ben).some((e) => e.type === "host")).toBe(false);
    expect(errors).toEqual([]);
  });

  test("what a player shares goes to the server, not to the others", async () => {
    const { join } = start(game);
    const ana = await join("Ana");
    ana.share("move", 1);
    ana.share("secret", "left");
    await wait(300);
    const ben = await join("Ben");
    expect(ben.valueOf(1, "secret")).toBeUndefined();
    ana.share("secret", "right");
    await wait(300);
    expect(ben.valueOf(1, "secret")).toBeUndefined();
  });

  test("someone who joins midway gets everything as it is now", async () => {
    const { join } = start(game);
    const ana = await join("Ana");
    ana.share("move", 1);
    await wait(500);
    const ben = await join("Ben");
    expect(ben.valueOf(1, "x")).toBe(ana.valueOf(1, "x"));
    expect(ben.valueOf(2, "x")).toBe(0);
  });

  test("cheating values change nothing", async () => {
    const { join, cheat } = start(game);
    const ana = await join("Ana");
    const { send } = await cheat();
    const values: Record<string, Shared> = { coins: 999, x: 5000, phase: "over" };
    send({ type: "share", set: { ...values, move: 1_000_000 } });
    send({ type: "give", player: 2, set: values });
    send({ type: "give", player: 1, set: { coins: -5 } });
    send({ type: "room", set: values });
    send({ type: "manage", locked: true, remove: 1, host: 2 });
    send({ type: "say", messages: [{ name: "grab", value: 0 }] });
    await wait(200);
    expect(ana.status).toBe("in");
    expect(ana.host).toBe(0);
    expect(ana.roomValues()).toEqual({ phase: "play" });
    expect(ana.valueOf(1, "coins")).toBe(0);
    expect(ana.valueOf(2, "coins")).toBe(0);
    // Asking to move a million times too fast is the same as asking to move.
    expect(ana.valueOf(2, "x")).toBeLessThanOrEqual(30);
    expect((await join("Cy")).me).toBe(3);
  });

  test("a message is something a player asks for, and the script decides", async () => {
    const { join } = start(game);
    const ana = await join("Ana");
    const ben = await join("Ben");
    ana.say("grab", 0);
    await wait(200);
    expect(ben.valueOf(1, "coins")).toBe(0);
    ana.share("move", 1);
    await wait(1000);
    ana.say("grab", 0);
    await wait(200);
    expect(ben.valueOf(1, "coins")).toBe(1);
    expect(heardBy(ben)).toContainEqual({ type: "message", from: 0, name: "grabbed", value: 1 });
  });

  test("a dropped player comes back to their place", async () => {
    const { match, open, join } = start(game);
    const ben = await join("Ben");
    let line: ReturnType<typeof open> | undefined;
    const ana = new RoomClient(open);
    const joined = ana.joinMatch("Ana", { open: () => (line = open()) });
    await wait(200);
    await joined;
    ana.share("move", 1);
    await wait(500);
    line!.close();
    await wait(50);
    expect(ana.status).toBe("reconnecting");
    expect(ben.numbers).toEqual([1]);
    await wait(1000);
    expect(ana.status).toBe("in");
    expect(ana.me).toBe(2);
    expect(ana.valueOf(2, "coins")).toBe(0);
    expect(match.ended).toBeUndefined();
    ana.leave();
  });

  test("it ends when nobody is left", async () => {
    const { match, join } = start(game);
    const ana = await join("Ana");
    await wait(MATCH_LIMITS.empty * 2000);
    expect(match.ended).toBeUndefined();
    ana.leave();
    await wait((MATCH_LIMITS.empty + 2) * 1000);
    expect(match.ended).toBe("over");
  });

  test("someone who does nothing for a long time makes room", async () => {
    const { join } = start(game);
    const ana = await join("Ana");
    await wait((MATCH_LIMITS.idle + 2) * 1000);
    expect(ana.status).toBe("out");
    expect(ana.problem).toMatch(/didn't play/);
  }, 20_000);

  test("joining a full match goes on to the next", async () => {
    const places: string[] = [];
    const full = start(file([b.onStart([say("setRoomSize", b.num(1))])]));
    const roomy = start(game);
    await full.join("Ana");
    const ben = new RoomClient((code, _server, share) => {
      places.push(`${share}/${code}`);
      return code === "1" ? full.open() : roomy.open();
    });
    const joined = ben.joinMatch("Ben", { share: "abc", version: 3 });
    await wait(300);
    await joined;
    expect(places).toEqual(["abc/1", "abc/2"]);
    expect(ben.status).toBe("in");
    ben.leave();
  });
});

describe("limits", () => {
  const forever = (...body: Stmt[]) => file([b.onStart([b.while(b.bool(true), body)])]);

  test("a loop that never pauses stops, and the match goes on", async () => {
    const { match, errors, join } = start(forever(b.let("a", b.num(1))));
    await join("Ana");
    await wait(500);
    expect(errors[0]).toMatch(/steps/);
    expect(match.ended).toBeUndefined();
  });

  test("scripts that use every step for too long end it", async () => {
    const heavy = file([b.everyFrame([b.while(b.bool(true), [b.let("a", b.num(1))])])]);
    const { match, join } = start(heavy);
    const ana = await join("Ana");
    await wait((MATCH_LIMITS.slowTicks + 5) * 50);
    expect(match.ended).toBe("broken");
    expect(ana.problem).toMatch(/server scripts/);
  });

  test("memory that keeps growing ends it", async () => {
    const grow = file(
      [
        b.onStart([
          b.forever([
            b.let("row", b.list(types.text)),
            b.repeat(b.num(500), [
              b.do(
                b.call(
                  "push",
                  b.v("row"),
                  b.op(b.text("x".repeat(400)), "+", b.call("toText", b.v("n"))),
                ),
              ),
              b.set("n", b.op(b.v("n"), "+", b.num(1))),
            ]),
            b.do(b.call("push", b.v("rows"), b.v("row"))),
          ]),
        ]),
      ],
      {
        globals: [
          b.let("rows", b.list(types.list(types.text)), types.list(types.list(types.text))),
          b.let("n", b.num(0)),
        ],
      },
    );
    const { match } = start(grow);
    expect(match.problems).toEqual([]);
    await wait(3000);
    expect(match.ended).toBe("broken");
  });

  test("blocks for a player's game don't work on the server", () => {
    const { match } = start(
      file([b.onStart([b.ext(N, "fetchText", {}, [b.text("http://10.0.0.1")])])]),
    );
    expect(match.ended).toBe("broken");
    expect(match.problems.join()).toMatch(/runs on the server|can't go here/);
  });

  test("a project's JSON with names that reach too far isn't read", () => {
    const json = JSON.stringify([game]);
    expect(readServerFiles(json)).toHaveLength(1);
    expect(readServerFiles(json.replaceAll('"player"', '"__proto__"'))).toBeUndefined();
    expect(readServerFiles(json.replace('"records"', '"__proto__"'))).toBeUndefined();
    expect(readServerFiles("{}")).toBeUndefined();
    expect(readServerFiles("[")).toBeUndefined();
    expect(readServerFiles(" ".repeat(MATCH_LIMITS.program + 1))).toBeUndefined();
  });
});

test("smooth glides between the values that came", async () => {
  const { join } = start(game);
  const ana = await join("Ana");
  const ben = await join("Ben");
  ben.smooth(1, "x");
  ana.share("move", 1);
  const seen: number[] = [];
  for (let i = 0; i < 60; i++) {
    await wait(16);
    seen.push(Number(ben.smooth(1, "x")));
  }
  const steps = seen.slice(1).map((x, i) => x - seen[i]!);
  expect(Math.min(...steps)).toBeGreaterThanOrEqual(0);
  // The server moves 5 at a time; drawn, it never jumps that far.
  expect(Math.max(...steps)).toBeLessThan(4);
  expect(seen.at(-1)).toBeGreaterThan(40);
});
