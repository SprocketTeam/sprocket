import { describe, expect, test } from "vite-plus/test";
import {
  allViews,
  BLOCKS,
  markDebuggerReveal,
  nextView,
  pickView,
  revealShowsBlocks,
  scriptViews,
  viewOf,
} from "../src/editor/panels/scriptView.ts";

describe("script views", () => {
  test("the switch is Blocks | Code; read-only views come after, from View as", () => {
    expect(scriptViews(true).map((v) => v.name)).toEqual(["Blocks", "Code"]);
    expect(allViews(true).map((v) => v.id)).toEqual([BLOCKS, "typescript", "python"]);
  });

  test("a script opens as what it's written in", () => {
    expect(viewOf({})).toBe(BLOCKS);
    expect(viewOf({ code: true })).toBe("typescript");
  });

  test("only Blocks when the workspace hides text", () => {
    expect(scriptViews(false).map((v) => v.id)).toEqual([BLOCKS]);
  });

  test("a view the workspace doesn't show falls back to Blocks", () => {
    expect(pickView("typescript", scriptViews(true))).toBe("typescript");
    expect(pickView("typescript", scriptViews(false))).toBe(BLOCKS);
    expect(pickView("python", scriptViews(false))).toBe(BLOCKS);
    expect(pickView("ruby", scriptViews(true))).toBe(BLOCKS);
    expect(pickView(undefined, scriptViews(true))).toBe(BLOCKS);
  });

  test("switching goes round the views", () => {
    const views = scriptViews(true);
    expect(nextView(BLOCKS, views)).toBe("typescript");
    expect(nextView("typescript", views)).toBe(BLOCKS);
    expect(nextView("python", views)).toBe("typescript");
    expect(nextView(undefined, views)).toBe("typescript");
    expect(nextView(BLOCKS, scriptViews(false))).toBe(BLOCKS);
  });
});

describe("reveals", () => {
  test("a reveal in this script shows Blocks; one elsewhere doesn't", () => {
    expect(revealShowsBlocks({ scriptId: "a", seq: 1 }, "a")).toBe(true);
    expect(revealShowsBlocks({ scriptId: "b", seq: 2 }, "a")).toBe(false);
    expect(revealShowsBlocks(null, "a")).toBe(false);
  });

  test("the debugger's reveals keep the view", () => {
    markDebuggerReveal(3);
    expect(revealShowsBlocks({ scriptId: "a", seq: 3 }, "a")).toBe(false);
    expect(revealShowsBlocks({ scriptId: "a", seq: 4 }, "a")).toBe(true);
  });
});
