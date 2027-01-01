import { describe, expect, test } from "vite-plus/test";
import { emojiOf, parseImageValue } from "../src/ui/imageValue.ts";
import { emojiImage } from "../src/project/templateKit.ts";
import {
  asItems,
  isListKind,
  itemCount,
  moveItem,
  openPage,
  removeItem,
  setItem,
} from "../src/editor/panels/inspector/arrayPage.ts";

describe("image values", () => {
  test("existing values load as their source", () => {
    expect(parseImageValue("")).toEqual({ source: "none" });
    expect(parseImageValue("asset:abc")).toEqual({ source: "asset", id: "abc" });
    expect(parseImageValue("https://example.com/a.png")).toEqual({
      source: "web",
      url: "https://example.com/a.png",
    });
  });

  test("an emoji picture reads back as its emoji", () => {
    expect(emojiOf(emojiImage("⚽"))).toBe("⚽");
    expect(emojiOf(emojiImage("☀️"))).toBe("☀️");
    expect(emojiOf("https://x.png")).toBeUndefined();
    expect(emojiOf("asset:abc")).toBeUndefined();
  });
});

describe("list pages", () => {
  test("the row counts items in plain words", () => {
    expect(itemCount(0)).toBe("No items");
    expect(itemCount(1)).toBe("1 item");
    expect(itemCount(3)).toBe("3 items");
  });

  test("lists and scene lists open a page", () => {
    expect(isListKind("list")).toBe(true);
    expect(isListKind("scenes")).toBe(true);
    expect(isListKind("text")).toBe(false);
  });

  test("items are added, removed, changed and reordered", () => {
    expect(asItems(["a", "b"])).toEqual(["a", "b"]);
    expect(asItems("a")).toEqual([]);
    expect(moveItem(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
    expect(moveItem(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
    expect(moveItem(["a", "b"], 5, 0)).toEqual(["a", "b"]);
    expect(removeItem(["a", "b", "a"], 2)).toEqual(["a", "b"]);
    expect(setItem(["a", "b"], 1, "c")).toEqual(["a", "c"]);
  });

  test("a page stays open only for its node and a prop it still has", () => {
    const page = { owner: "n1", prop: "collider.points" };
    expect(openPage(null, "n1", ["collider.points"])).toBeNull();
    expect(openPage(page, "n1", ["collider.points"])).toBe("collider.points");
    expect(openPage(page, "n2", ["collider.points"])).toBeNull();
    expect(openPage(page, "n1", [])).toBeNull();
  });
});
