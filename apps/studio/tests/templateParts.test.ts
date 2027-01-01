import { describe, expect, test } from "vite-plus/test";
import type { Value } from "@sprocket/lang";
import { expandTree } from "../src/project/instances.ts";
import { allNodes } from "../src/project/model.ts";
import { AppSession } from "../src/project/session.ts";
import { TEMPLATES } from "../src/project/templates.ts";

function open(template: string, scene?: string) {
  const project = TEMPLATES.find((t) => t.id === template)!.make();
  const errors: string[] = [];
  const session = new AppSession(project, {
    print: () => {},
    error: (node, _script, message) => errors.push(`${node.name}: ${message}`),
    info: (message) => errors.push(message),
  });
  session.run(scene && project.scenes.find((s) => s.name === scene)!.id);
  const tick = (n = 2) => {
    for (let i = 0; i < n; i++) session.tick(1 / 60);
  };
  tick();
  const nodes = () => allNodes(expandTree(project, session.tree).root);
  const node = (name: string) => nodes().find((n) => n.name === name)!;
  const prop = (name: string, key: string) => session.prop(node(name).id, key);
  const shared = (name: string) => session.runtimes.find((r) => r.node.name === name)!.runtime;
  const press = (name: string) => {
    session.press(name, "", node(name).id);
    tick();
  };
  return { session, errors, tick, nodes, prop, shared, press };
}

describe("components that used to be nodes a script rewrote", () => {
  test("the timer's presets mark the one that's picked, and picking sets the time", () => {
    const { errors, prop, shared, press } = open("timer");
    const presets = [1, 5, 10, 25];
    const picked = () => presets.filter((n) => prop(`Preset${n}`, "color") === "#2f62e6");
    expect(presets.map((n) => prop(`Preset${n}`, "text"))).toEqual(presets.map((n) => `${n} min`));
    expect(picked()).toEqual([5]);
    press("Preset10");
    expect(picked()).toEqual([10]);
    expect(["total", "left"].map((name) => shared("Countdown").readGlobal(name))).toEqual([
      600, 600,
    ]);
    expect(prop("TimeText", "text")).toBe("10:00");
    expect(errors).toEqual([]);
  });

  test("the timer starts, pauses, resumes, resets, and ends", () => {
    const { errors, prop, press, tick, shared } = open("timer");
    const shown = () => ["Status", "TimeText", "StartButton"].map((name) => prop(name, "text"));
    press("LessButton");
    expect(shown()).toEqual(["", "4:00", "Start"]);
    press("MoreButton");
    press("StartButton");
    tick(90);
    expect(shown()).toEqual(["Running", "4:59", "Pause"]);
    press("StartButton");
    expect(shown()).toEqual(["Paused", "4:59", "Resume"]);
    press("ResetButton");
    expect(shown()).toEqual(["", "5:00", "Start"]);
    press("StartButton");
    shared("Countdown").writeGlobal("left", 0.1);
    tick(20);
    expect(shown()).toEqual(["Time's up", "0:00", "Start"]);
    press("MoreButton");
    expect(shown()).toEqual(["", "1:00", "Start"]);
    expect(errors).toEqual([]);
  });

  test("the website's tabs open their page and mark it", () => {
    const { errors, prop, press, session, nodes } = open("website");
    const tabs = ["Home", "Menu", "Order"];
    const marked = () => tabs.filter((t) => prop(`${t}Tab`, "color") === "#2f6b4c");
    expect(marked()).toEqual(["Home"]);
    expect(nodes().filter((n) => n.name === "ProductName")).toHaveLength(4);
    press("MenuTab");
    expect(session.subsceneInfo?.name).toBe("Menu");
    expect(marked()).toEqual(["Menu"]);
    expect(nodes().filter((n) => n.name === "ProductName")).toHaveLength(12);
    expect(errors).toEqual([]);
  });

  test("what's added on the menu is in the order, with a total", () => {
    const { errors, prop, press } = open("website");
    press("OrderTab");
    expect(prop("Empty", "visible")).toBe(true);
    press("MenuTab");
    press("AddButton");
    press("AddButton");
    expect(prop("OrderTab", "text")).toBe("Order (2)");
    press("OrderTab");
    expect(prop("Checkout", "visible")).toBe(true);
    expect(prop("Count", "text")).toBe("2");
    expect(prop("Total", "text")).toBe("$6");
    press("LessButton");
    expect(prop("Total", "text")).toBe("$3");
    press("LessButton");
    expect(prop("Empty", "visible")).toBe(true);
    expect(errors).toEqual([]);
  });

  const left = (
    id: string,
    scene: string | undefined,
    file: string,
    count: string,
    row: string,
  ) => {
    const { errors, prop, shared, tick } = open(id, scene);
    const shown = () => [1, 2, 3].filter((n) => prop(`${row}${n}`, "visible") === true);
    const places = [1, 2, 3].map((n) => prop(`${row}${n}`, "x"));
    expect(places).toEqual([0, 1, 2].map((n) => n * Number(places[1])));
    for (const [n, expected] of [
      [2, [1, 2]],
      [3, [1, 2, 3]],
      [1, [1]],
    ] as const) {
      shared(file).writeGlobal(count, n as Value);
      tick();
      expect(shown()).toEqual(expected);
    }
    expect(errors).toEqual([]);
  };
  test("Brick Breaker shows a ball for each life left", () =>
    left("brick-breaker", undefined, "Game", "lives", "Life"));
  test("Space Shooter shows a ship for each life left", () =>
    left("space-shooter", "Game", "Player", "lives", "Life"));
});
