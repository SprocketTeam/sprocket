import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { copyFromPreview, takeCopyRequest } from "../src/editor/projects/projectLink.ts";
import { previewFile, previewShare } from "../src/preview/load.ts";
import { toFile } from "../src/project/files.ts";
import { TEMPLATES } from "../src/project/templates.ts";

const ID = "abcdefghjkmnpqrstuvw";
const project = TEMPLATES[0]!.make();
const about = (access: object) =>
  Response.json({ name: "Hop", username: "sam", access: { embeds: true, ...access } });

function serve(access: object) {
  const asked: { url: string; headers: Headers }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      asked.push({ url, headers: new Headers(init?.headers) });
      return url.endsWith("/file") || url.endsWith(".sprocket")
        ? new Response(toFile(project, {}) as Uint8Array<ArrayBuffer>)
        : about(access);
    }),
  );
  return asked;
}

beforeEach(() => {
  vi.stubGlobal("location", new URL("https://studio.example/preview"));
  // Node 24 has none.
  const stored = new Map<string, string>();
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
    removeItem: (key: string) => void stored.delete(key),
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test("a shared project shows its scenes and scripts, and saves nothing", async () => {
  const asked = serve({ blocks: true, copies: true });
  const saved = JSON.stringify(localStorage);
  const preview = await previewShare(ID);
  if ("error" in preview) throw new Error(preview.error);
  expect(preview).toMatchObject({ name: "Hop", from: "By sam", copies: true, share: ID });
  expect(preview.linked.project.scenes.length).toBe(project.scenes.length);
  expect(preview.scripts.length).toBeGreaterThan(0);
  expect(preview.scripts.every((s) => s.code)).toBe(true);
  expect(asked.at(-1)!.headers.has("x-sprocket-view")).toBe(true);
  expect(JSON.stringify(localStorage)).toBe(saved);
});

test("the owner's switches count: no copies, or nothing at all", async () => {
  serve({ blocks: true, copies: false });
  expect(await previewShare(ID)).toMatchObject({ copies: false });
  const asked = serve({ blocks: false, copies: false });
  expect(await previewShare(ID)).toHaveProperty("error");
  expect(asked.some(({ url }) => url.endsWith("/file"))).toBe(false);
});

test("a file on another site opens too, and nothing that isn't a web address", async () => {
  serve({});
  expect(await previewFile("https://example.com/Hop.sprocket")).toMatchObject({
    from: "From example.com",
    copies: true,
  });
  for (const address of ["", "javascript:alert(1)", "data:text/plain,x", "file:///etc/hosts"])
    expect(await previewFile(address), address).toHaveProperty("error");
});

test("a copy starts only from the preview, once", () => {
  expect(takeCopyRequest()).toBeNull();
  vi.stubGlobal("location", { assign: vi.fn() });
  copyFromPreview("https://example.com/Hop.sprocket");
  expect(takeCopyRequest()).toBe("https://example.com/Hop.sprocket");
  expect(takeCopyRequest()).toBeNull();
});
