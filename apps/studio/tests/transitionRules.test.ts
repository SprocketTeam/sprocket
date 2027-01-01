import { describe, expect, test } from "vite-plus/test";
import { transitionOf } from "../src/project/model.ts";
import {
  formatRule,
  newRule,
  parseRule,
  rulesOf,
  ruleSpan,
  transitionLength,
} from "../src/project/transitionRules.ts";

describe("advanced transition lines", () => {
  test("a full line reads back the same", () => {
    const line = "Heading: morph Logo, delay 0.1, time 0.4, ease easeOut";
    const rule = parseRule(line)!;
    expect(rule).toMatchObject({
      name: "Heading",
      action: "morph",
      target: "Logo",
      delay: 0.1,
      time: 0.4,
      ease: "easeOut",
    });
    expect(formatRule(rule)).toBe(line);
  });

  test("defaults are left out of the line", () => {
    expect(formatRule(newRule("Play", "slide"))).toBe("Play: slide left");
    expect(formatRule({ ...newRule("Star", "morph"), target: "Star" })).toBe("Star: morph");
    expect(formatRule(newRule("Flash", "stay"))).toBe("Flash: stay");
  });

  test("unknown parts are skipped, and a later line for a name wins", () => {
    expect(parseRule("Play: wobble")).toBeNull();
    expect(parseRule("no colon")).toBeNull();
    expect(parseRule("Play: fade, ease sideways, delay -1")).toMatchObject({
      ease: "auto",
      delay: 0,
    });
    const rules = rulesOf(["Play: fade", "Help: cut", "Play: slide up"]);
    expect(rules.map(formatRule)).toEqual(["Play: slide up", "Help: cut"]);
  });

  test("a node's span runs the transition longer", () => {
    const late = { ...newRule("Play"), delay: 0.4, time: 0.5 };
    expect(ruleSpan(late, 0.5)).toEqual({ start: 0.4, end: 0.9 });
    expect(ruleSpan({ ...newRule("Help", "cut"), delay: 0.2 }, 0.5)).toEqual({
      start: 0.2,
      end: 0.2,
    });
    expect(transitionLength(0.5, [late])).toBeCloseTo(0.9);
    expect(transitionLength(0.5, [])).toBe(0.5);
  });

  test("only advanced mode hands its nodes to the transition", () => {
    const props = { transition: "fade", transitionNodes: ["Play: slide right"] };
    expect(transitionOf(props)!.rules).toEqual([]);
    expect(transitionOf({ ...props, transitionMode: "advanced" })!.rules).toMatchObject([
      { name: "Play", action: "slide", toward: "right" },
    ]);
  });
});
