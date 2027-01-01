import { beforeEach, expect, test, vi } from "vite-plus/test";

const data = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => data.get(k) ?? null,
  setItem: (k: string, v: string) => void data.set(k, v),
  removeItem: (k: string) => void data.delete(k),
  key: (i: number) => [...data.keys()][i] ?? null,
  get length() {
    return data.size;
  },
});
vi.stubGlobal("location", new URL("https://studio.test/"));

const stopped: string[] = [];
// There's no iframe here, so the code runs in the page, with the same messages.
vi.mock("../src/extensions/sandbox.ts", async (actual) => {
  const real = await actual<typeof import("../src/extensions/sandbox.ts")>();
  return {
    ...real,
    loadSandboxed: async (source: string, points: never[]) => {
      const handle = await real.loadSandboxed(source, points, { unsandboxed: true });
      const stop = () => {
        stopped.push(handle.extension.id);
        handle.stop();
      };
      return { ...handle, stop };
    },
  };
});

const { setSetting } = await import("../src/settings.ts");
const { asksForMore, catalogEntry, confirmInstall, grantsOf, prepareFromUrl, reload, uninstall } =
  await import("../src/extensions/installed.ts");

const URL_ = "https://extensions.test/app.js";
let code = "";
vi.stubGlobal("fetch", async () => new Response(code));

function host(version: string, more: object = {}) {
  const manifest = {
    id: "test.app",
    name: "App",
    version,
    publisher: "Test",
    description: "",
    permissions: ["storage", "notifications"],
    granularPermissions: true,
    contributes: {},
    ...more,
  };
  code = `Sprocket.register(${JSON.stringify(manifest)});`;
}
const command = { contributes: { commands: [{ id: "go", title: "Go" }] } };

beforeEach(async () => {
  uninstall("test.app");
  data.clear();
  stopped.length = 0;
  setSetting("extensions.allowOutside", true);
  host("1.0.0", { permissions: ["storage", "notifications", "commands"] });
  confirmInstall(await prepareFromUrl(URL_), ["storage", "commands"]);
});

test("an update that asks for nothing new goes in with what was allowed", async () => {
  host("1.1.0", { ...command, permissions: ["storage", "notifications", "commands"] });
  expect(await reload("test.app")).toEqual({ kind: "reloaded" });
  expect(catalogEntry("test.app")!.extension.version).toBe("1.1.0");
  expect(grantsOf("test.app")).toEqual(["storage", "commands"]);
  host("1.2.0", { permissions: ["storage"] });
  expect(await reload("test.app")).toEqual({ kind: "reloaded" });
  expect(grantsOf("test.app")).toEqual(["storage"]);
});

test("one that asks for more, or needs another extension, is reviewed", async () => {
  host("1.1.0", { permissions: ["storage", "notifications", "commands", "network"] });
  const asked = await reload("test.app");
  expect(asked.kind).toBe("review");
  expect(catalogEntry("test.app")!.extension.version).toBe("1.0.0");
  // Turned down, it isn't asked about again.
  const { sha256 } = (asked as { pending: { source: { sha256?: string } } }).pending.source;
  expect(await reload("test.app", sha256)).toEqual({ kind: "unchanged" });

  const permissions = ["storage", "notifications", "commands"];
  host("1.1.0", {
    permissions,
    dependencies: [{ id: "test.other", version: "^1.0.0", source: "./other.js" }],
  });
  expect((await reload("test.app")).kind).toBe("review");
});

test("a new site counts as more", () => {
  const network = (hosts?: string[]) => ({ permissions: ["network" as const], hosts });
  expect(asksForMore(network(["a.com", "b.com"]), network(["a.com"]))).toBe(true);
  expect(asksForMore(network(), network(["a.com"]))).toBe(true);
  expect(asksForMore(network(["a.com"]), network(["a.com", "b.com"]))).toBe(false);
  expect(asksForMore(network(["a.com"]), network())).toBe(false);
});
