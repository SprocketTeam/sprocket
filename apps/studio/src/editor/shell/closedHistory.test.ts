import { describe, expect, it } from "vite-plus/test";
import { dropClosed, pushClosed, type ClosedTab } from "./closedHistory.ts";

const tab = (id: string): ClosedTab => ({
  id,
  component: "script",
  title: id,
  area: "main",
  groupId: "g",
  index: 0,
});

describe("closed tab history", () => {
  it("lists the newest first", () => {
    const list = pushClosed(pushClosed([], tab("a")), tab("b"));
    expect(list.map((e) => e.id)).toEqual(["b", "a"]);
  });

  it("keeps one entry per tab, moved to the front", () => {
    const list = pushClosed(pushClosed(pushClosed([], tab("a")), tab("b")), tab("a"));
    expect(list.map((e) => e.id)).toEqual(["a", "b"]);
  });

  it("is bounded", () => {
    let list: ClosedTab[] = [];
    for (let i = 0; i < 30; i++) list = pushClosed(list, tab(`t${i}`));
    expect(list).toHaveLength(20);
    expect(list[0]!.id).toBe("t29");
  });

  it("drops an entry", () => {
    expect(dropClosed([tab("a"), tab("b")], "a").map((e) => e.id)).toEqual(["b"]);
  });
});
