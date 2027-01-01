import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { embedSource } from "../src/player/embedSource.ts";
import { toFile } from "../src/project/files.ts";
import { emptyApp } from "../src/project/templateList.ts";
import { store } from "../src/project/store.ts";

const ORIGIN = "https://studio.example.com";
const from = (search: string) => embedSource(search, ORIGIN);

describe("an embed's address", () => {
  beforeEach(() => void vi.stubGlobal("fetch", vi.fn()));
  afterEach(() => void vi.unstubAllGlobals());

  test("names a template or a project file, and nothing else", () => {
    expect(from("")).toBeUndefined();
    expect(from("?template=nope")).toBeUndefined();
    expect(from("?project=javascript:alert(1)")).toBeUndefined();
    expect(from("?project=data:text/plain,hi")).toBeUndefined();
    expect(from("?template=platformer")).toMatchObject({ autoplay: false });
    expect(from("?template=platformer")!.host).toBeUndefined();
    expect(from("?project=https://a.example/x.sprocket&autoplay")).toMatchObject({
      host: "a.example",
      autoplay: true,
    });
  });

  test("a project file loads without cookies", async () => {
    vi.mocked(fetch).mockResolvedValue(new Response(toFile({ ...emptyApp(), name: "Hop" })));
    await from("?project=https://a.example/x.sprocket")!.load();
    expect(store.state.project.name).toBe("Hop");
    expect(vi.mocked(fetch).mock.calls[0]![1]).toEqual({ credentials: "omit" });
  });

  test("a shared project's owner says so, because they don't count as a visitor", async () => {
    vi.mocked(fetch).mockImplementation(
      async () => new Response(toFile({ ...emptyApp(), name: "Hop" })),
    );
    const share = "a".repeat(20);
    await from(`?share=${share}&page`)!.load();
    await from(`?share=${share}&page&own`)!.load();
    const asked = vi
      .mocked(fetch)
      .mock.calls.map(([url]) => new URL(url as URL).searchParams.has("own"));
    expect(asked).toEqual([false, true]);
  });

  test("says what went wrong", async () => {
    const load = () => from("?project=https://a.example/x.sprocket")!.load();
    vi.mocked(fetch).mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(load()).rejects.toThrow("a.example has to allow other sites");
    vi.mocked(fetch).mockResolvedValue(new Response("", { status: 404 }));
    await expect(load()).rejects.toThrow("isn't there");
    vi.mocked(fetch).mockResolvedValue(new Response("hello"));
    await expect(load()).rejects.toThrow("isn't a Sprocket project");
  });
});
