import { describe, expect, test } from "vite-plus/test";
import { type Hit, nextBelow, topPick } from "../src/editor/scene/pickOrder.ts";

const at = (id: string, more: Partial<Hit> = {}): Hit => ({ id, ...more });
const inside =
  (...ids: string[]) =>
  (id: string) =>
    ids.includes(id);

describe("what a click in the Scene view picks", () => {
  const stack = [at("frog"), at("hills"), at("sky")];

  test("the node on top, whichever is selected", () => {
    expect(topPick(stack, "")?.id).toBe("frog");
    expect(topPick(stack, "sky")?.id).toBe("frog");
  });

  test("a see-through layout gives way to what's behind it", () => {
    const hud = at("hud", { clear: true });
    expect(topPick([hud, ...stack], "")?.id).toBe("frog");
    expect(topPick([hud], "")?.id).toBe("hud");
  });

  test("a see-through row wins over the card it's in", () => {
    const card = at("card", { holds: inside("row") });
    expect(topPick([at("row", { clear: true }), card], "")?.id).toBe("row");
  });

  test("an invisible node only when it's selected", () => {
    const flash = at("flash", { hidden: true });
    expect(topPick([flash], "")).toBeUndefined();
    expect(topPick([flash], "flash")?.id).toBe("flash");
    expect(topPick([at("sky"), flash], "flash")?.id).toBe("sky");
  });
});

describe("what an Option-click picks", () => {
  const stack = [at("frog"), at("hills"), at("flash", { hidden: true })];

  test("goes one deeper each time, then starts over", () => {
    let id = "";
    const picks = Array.from({ length: 4 }, () => (id = nextBelow(stack, id)!.id));
    expect(picks).toEqual(["hills", "flash", "frog", "hills"]);
  });

  test("the only node there, or nothing on an empty spot", () => {
    expect(nextBelow([at("sky")], "")?.id).toBe("sky");
    expect(nextBelow([], "")).toBeUndefined();
  });
});
