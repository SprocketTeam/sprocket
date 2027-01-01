import { describe, expect, test, vi } from "vite-plus/test";
import {
  readUrlParamsMessage,
  shareEmbedUrl,
  urlParamsMessage,
  withLinkValues,
} from "@sprocket/course";
import { embedLink, later, pageLink, urlParams } from "../src/player/link.ts";

const ID = "abcdefghijkl";

describe("a project's own link", () => {
  test("an exported page's is its address, without what this visit had", () => {
    const link = pageLink("https://example.com/game/?room=ABCDE&code=x#top", false);
    expect(link.params.get("room")).toBe("ABCDE");
    expect(link.params.get("nope")).toBeUndefined();
    expect(link.to({})).toBe("https://example.com/game/");
    expect(link.to({ room: "F G&H" })).toBe("https://example.com/game/?room=F+G%26H");
  });

  test("a file or a desktop app has none", () => {
    expect(pageLink("file:///game.html?room=A", false).to({ room: "B" })).toBe("");
    expect(pageLink("http://tauri.localhost/", true).to({ room: "B" })).toBe("");
  });

  test("a shared project's is its page, whose values reach the embed as one parameter", () => {
    const page = `https://sprocket.example/p/${ID}`;
    const to = embedLink("https://studio.example/embed?share=x&page", page).to({
      room: "A&share=evil",
    });
    expect(to).toBe(`${page}?room=A%26share%3Devil`);
    const embed = withLinkValues(
      `${shareEmbedUrl(ID, "https://sprocket.example")}&page`,
      new URL(to).searchParams,
    );
    const params = new URL(embed).searchParams;
    expect(params.getAll("share")).toEqual([ID]);
    expect(embedLink(embed, page).params.get("room")).toBe("A&share=evil");
  });

  test("values can't pick another project, and too many are left out", () => {
    const base = `https://studio.example/embed?share=${ID}`;
    const made = withLinkValues(base, new URLSearchParams("share=other&template=tasks"));
    expect(new URL(made).searchParams.getAll("share")).toEqual([ID]);
    expect(new URL(made).searchParams.has("template")).toBe(false);
    expect(withLinkValues(base, new URLSearchParams({ room: "x".repeat(5000) }))).toBe(base);
    expect(withLinkValues(base, new URLSearchParams())).toBe(base);
  });

  test("a template's embed keeps its values apart from its settings", () => {
    const link = embedLink("https://studio.example/embed?template=star-rush&autoplay");
    const to = link.to({ room: "ABCDE" });
    expect(new URL(to).searchParams.get("template")).toBe("star-rush");
    expect(embedLink(to).params.get("room")).toBe("ABCDE");
    expect(embedLink(to).params.get("template")).toBeUndefined();
  });
});

describe("URL parameters a script changes", () => {
  const params = (query: string, options = {}) => urlParams(new URLSearchParams(query), options);

  test("read back at once, and are written whole", () => {
    const written: string[] = [];
    const mine = params("room=A&level=2", { write: (query: string) => written.push(query) });
    mine.set("room", "B & C");
    mine.set("level", undefined);
    mine.set("level", undefined);
    expect(mine.get("room")).toBe("B & C");
    expect(mine.keys()).toEqual(["room"]);
    expect(written).toEqual(["room=B+%26+C&level=2", "room=B+%26+C"]);
  });

  test("what signing in uses is hidden", () => {
    const mine = params("code=secret&room=A", { reserved: ["code", "state"] });
    expect(mine.get("code")).toBeUndefined();
    expect(mine.keys()).toEqual(["room"]);
    expect(() => mine.set("state", "x")).toThrow(/Signing in uses/);
  });

  test("too many or too long are refused, and what was there stays", () => {
    const mine = params("room=A");
    expect(() => mine.set("room", "x".repeat(3000))).toThrow(/can hold/);
    expect(mine.get("room")).toBe("A");
    expect(() => mine.set("", "x")).toThrow(/needs a name/);
  });

  test("only the last of many changes reaches the address", () => {
    vi.useFakeTimers();
    try {
      const shown: string[] = [];
      const write = later((query) => shown.push(query));
      for (let i = 0; i < 50; i++) write(`n=${i}`);
      vi.runAllTimers();
      expect(shown).toEqual(["n=49"]);
    } finally {
      vi.useRealTimers();
    }
  });

  test("the page only takes the embed's own message, within the limits", () => {
    expect(readUrlParamsMessage(urlParamsMessage("room=A"))?.get("room")).toBe("A");
    expect(readUrlParamsMessage({ type: "other", query: "room=A" })).toBeUndefined();
    expect(readUrlParamsMessage(urlParamsMessage(`a=${"x".repeat(2001)}`))).toBeUndefined();
    expect(readUrlParamsMessage("room=A")).toBeUndefined();
  });
});
