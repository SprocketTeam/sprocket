import { describe, expect, it } from "vite-plus/test";
import { changesSince } from "./lineChanges.ts";

describe("changesSince", () => {
  it("marks added, changed and deleted runs on the new lines", () => {
    const before = ["a", "b", "c", "d", "e"].join("\n");
    const after = ["a", "B", "c", "x", "y", "d"].join("\n");
    expect(changesSince(before, after)).toEqual([
      { from: 2, to: 2, kind: "modified", removed: ["b"] },
      { from: 4, to: 5, kind: "added", removed: [] },
      { from: 6, to: 6, kind: "deleted", removed: ["e"] },
    ]);
  });

  it("puts a deletion at the top above the first line", () => {
    expect(changesSince("a\nb", "b")).toEqual([
      { from: 1, to: 1, kind: "deleted", removed: ["a"], above: true },
    ]);
  });

  it("finds nothing when the text is the same", () => {
    expect(changesSince("a\nb", "a\nb")).toEqual([]);
  });
});
