import { b } from "@sprocket/lang";
import { expect, test } from "vite-plus/test";
import { FRAMES_KEPT, FrameTimes } from "../src/editor/scene/frameTimes.ts";
import { createNode } from "../src/project/model.ts";
import { AppSession } from "../src/project/session.ts";
import { attach, oneScene } from "./project.ts";

test("keeps the last frames, and sums each script's nodes", () => {
  const times = new FrameTimes();
  const unwatch = times.watch();
  times.script("a", 1, true, true);
  times.script("a", 2, false, true);
  times.script("b", 0.5, false, true);
  times.end(20, 4);
  times.script("b", 9, true, false);
  times.end(30, 10);
  expect(times.summary()).toEqual({
    fps: 40,
    slowestGap: 30,
    slowestStep: 10,
    steps: [4, 10],
    scripts: [
      { id: "b", nodes: 1, ran: true, average: 4.75, slowest: 9 },
      { id: "a", nodes: 2, ran: true, average: 1.5, slowest: 3 },
    ],
  });
  for (let i = 0; i < FRAMES_KEPT + 5; i++) times.end(10, 1);
  expect(times.summary().steps).toHaveLength(FRAMES_KEPT);
  expect(times.summary().scripts).toEqual([]);
  unwatch();
  times.end(10, 1);
  expect(times.summary().steps).toEqual([]);
});

test("a running session times each script, and says which ones ran", () => {
  const say = (id: string, ...body: ReturnType<typeof b.do>[]) => ({
    id,
    name: id,
    program: b.program({ scripts: [b.onStart(body)] }),
  });
  const print = b.do(b.call("print", b.text("hi")));
  const root = createNode("Container", "Main");
  attach(root, say("busy", b.forever([print])), say("done", b.do(b.call("print", b.text("x")))));
  const times = new FrameTimes();
  times.watch();
  let clock = 0;
  const errors: string[] = [];
  const session = new AppSession(oneScene(root), {
    // Each print takes 5 ms here.
    print: () => (clock += 5),
    error: (_node, _script, message) => errors.push(message),
    info: () => {},
    now: () => clock,
    scriptTime: times.script,
  });
  session.run();
  times.clear();
  session.tick(1 / 60);
  times.end(16, clock);
  session.dispose();
  expect(errors).toEqual([]);
  expect(times.summary().scripts).toEqual([
    { id: "busy", nodes: 1, ran: true, average: 5, slowest: 5 },
    { id: "done", nodes: 1, ran: false, average: 0, slowest: 0 },
  ]);
});
