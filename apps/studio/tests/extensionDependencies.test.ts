import { beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { b, type ExtensionDependency } from "@sprocket/lang";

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
const {
  cancelInstall,
  catalogEntry,
  confirmInstall,
  confirmInstallAll,
  grantsOf,
  missingDependencies,
  prepareFromUrl,
  sourceOf,
  uninstall,
  withDependencies,
} = await import("../src/extensions/installed.ts");
const { dependencyRows, neededBy } = await import("../src/extensions/dependencies.ts");
const { neededFor, removeConfirm, uninstallConfirm } = await import("../src/extensions/manage.ts");
const { blocksFrom } = await import("../src/extensions/uses.ts");
const { oneScene } = await import("./project.ts");
const { createNode } = await import("../src/project/model.ts");

const SITE = "https://extensions.test";
const web = new Map<string, string | null>();
const asked: string[] = [];
vi.stubGlobal("fetch", async (url: string) => {
  asked.push(url);
  const code = web.get(url);
  if (code === null) throw new TypeError("Failed to fetch");
  return code === undefined ? new Response("", { status: 404 }) : new Response(code);
});

/** Puts an extension on the web, as `/<name>.js`. */
function host(name: string, dependencies?: ExtensionDependency[], version = "1.0.0") {
  const manifest = {
    id: `test.${name}`,
    name,
    version,
    publisher: "Test",
    description: "",
    permissions: ["storage", "notifications"],
    granularPermissions: true,
    contributes: {},
    dependencies,
  };
  web.set(`${SITE}/${name}.js`, `Sprocket.register(${JSON.stringify(manifest)});`);
}
const on = (name: string, version = "^1.0.0", more: Partial<ExtensionDependency> = {}) => ({
  id: `test.${name}`,
  version,
  source: `./${name}.js`,
  ...more,
});
const prepare = (name: string) => prepareFromUrl(`${SITE}/${name}.js`);
const ids = (list: { id: string }[]) => list.map(({ id }) => id.replace("test.", ""));
const installedIds = () =>
  ids(JSON.parse(data.get("sprocket:extensions") ?? "[]") as { id: string }[]).toSorted();
const none = new Set<string>();

beforeEach(() => {
  for (const name of installedIds()) uninstall(`test.${name}`);
  data.clear();
  web.clear();
  asked.length = stopped.length = 0;
  setSetting("extensions.allowOutside", true);
});

describe("an extension's dependencies", () => {
  test("nothing is installed until someone agrees, and then what others need comes first", async () => {
    host("app", [on("blocks")]);
    host("blocks", [on("base")]);
    host("base");
    const pending = await prepare("app");
    const { needed, problems } = neededBy(pending.dependencies!);
    expect(problems).toEqual([]);
    expect(ids(needed)).toEqual(["base", "blocks"]);
    // Each one's permissions are there to show.
    expect(needed.map((d) => d.pending?.extension.permissions)).toEqual([
      ["storage", "notifications"],
      ["storage", "notifications"],
    ]);
    expect(installedIds()).toEqual([]);
    expect(catalogEntry("test.base")).toBeUndefined();

    const installed = confirmInstallAll(
      pending,
      new Map([
        ["test.app", ["storage"]],
        ["test.base", ["notifications"]],
      ]),
      none,
    );
    expect(ids(installed)).toEqual(["base", "blocks", "app"]);
    expect(installedIds()).toEqual(["app", "base", "blocks"]);
    expect(grantsOf("test.app")).toEqual(["storage"]);
    expect(grantsOf("test.base")).toEqual(["notifications"]);
    expect(grantsOf("test.blocks")).toEqual([]);
    expect(missingDependencies(catalogEntry("test.app")!.extension)).toEqual([]);
  });

  test("canceling stops everything that was downloaded", async () => {
    host("app", [on("blocks")]);
    host("blocks");
    cancelInstall(await prepare("app"));
    expect(ids(stopped.map((id) => ({ id }))).toSorted()).toEqual(["app", "blocks"]);
    expect(installedIds()).toEqual([]);
  });

  test("installing it without a review never brings them along", async () => {
    host("app", [on("blocks")]);
    host("blocks");
    confirmInstall(await prepare("app"), []);
    expect(installedIds()).toEqual(["app"]);
    expect(stopped).toEqual(["test.blocks"]);
    expect(ids(missingDependencies(catalogEntry("test.app")!.extension))).toEqual(["blocks"]);
  });

  test("two that need each other install once each", async () => {
    host("app", [on("other")]);
    host("other", [on("app"), on("third")]);
    host("third", [on("other")]);
    const pending = await prepare("app");
    expect(asked).toHaveLength(3);
    expect(neededBy(pending.dependencies!).problems).toEqual([]);
    confirmInstallAll(pending, new Map(), none);
    expect(installedIds()).toEqual(["app", "other", "third"]);
  });

  test("an optional one comes only when it's picked, with what it needs", async () => {
    host("app", [on("extra", "^1.0.0", { optional: true })]);
    host("extra", [on("base")]);
    host("base");
    const pending = await prepare("app");
    const plan = pending.dependencies!;
    const rows = (picked: Set<string>) =>
      dependencyRows(plan, picked).map((r) => [ids([r.there])[0], r.optional, r.included]);
    expect(rows(none)).toEqual([["extra", true, false]]);
    expect(rows(new Set(["test.extra"]))).toEqual([
      ["base", false, true],
      ["extra", true, true],
    ]);
    confirmInstallAll(pending, new Map(), none);
    expect(installedIds()).toEqual(["app"]);
    expect(stopped.toSorted()).toEqual(["test.base", "test.extra"]);
  });

  test("a failed download says so, and trying again can fix it", async () => {
    host("app", [on("gone"), on("offline")]);
    web.set(`${SITE}/offline.js`, null);
    const pending = await prepare("app");
    const { problems } = neededBy(pending.dependencies!);
    expect(problems.map((p) => p.problem)).toEqual([
      "Couldn't download it (404).",
      expect.stringMatching(/fetch/),
    ]);
    expect([...pending.dependencies!.found.values()].every((d) => d.retry)).toBe(true);
    host("gone");
    host("offline");
    const again = await withDependencies(pending);
    expect(neededBy(again.dependencies!).problems).toEqual([]);
  });

  test("a wrong version, a wrong extension, and no source are problems", async () => {
    host("app", [
      on("old", "^2.0.0"),
      on("renamed"),
      { id: "test.nowhere", version: "1.0.0" },
      { id: "sprocket.networking", version: ">=99.0.0" },
    ]);
    host("old");
    host("base");
    web.set(`${SITE}/renamed.js`, web.get(`${SITE}/base.js`)!);
    const { problems } = neededBy((await prepare("app")).dependencies!);
    expect(ids(problems)).toEqual(["old", "renamed", "nowhere", "sprocket.networking"]);
    expect(problems[0]!.problem).toMatch(/v1\.0\.0, and it needs \^2\.0\.0/);
    expect(problems[1]!.problem).toMatch(/`test\.base` instead/);
    expect(stopped.toSorted()).toEqual(["test.base", "test.old"]);
  });

  test("two that need different versions of one are a problem", async () => {
    host("app", [on("one"), on("two")]);
    host("one", [on("base", "^1.0.0")]);
    host("two", [on("base", "^2.0.0")]);
    host("base");
    const { problems } = neededBy((await prepare("app")).dependencies!);
    expect(problems).toHaveLength(1);
    expect(problems[0]!.problem).toBe("It needs base ^2.0.0, not v1.0.0.");
  });

  test("one that's here already isn't downloaded, and an old one is updated", async () => {
    host("base");
    confirmInstall(await prepare("base"), []);
    asked.length = 0;
    host("app", [on("base")]);
    let plan = (await prepare("app")).dependencies!;
    expect(asked).toHaveLength(1);
    expect(plan.found.get("test.base")).toMatchObject({ state: "installed", version: "1.0.0" });

    host("app", [on("base", "^2.0.0")]);
    host("base", undefined, "2.1.0");
    const pending = await prepare("app");
    plan = pending.dependencies!;
    expect(plan.found.get("test.base")).toMatchObject({ state: "update", version: "2.1.0" });
    confirmInstallAll(pending, new Map(), none);
    expect(catalogEntry("test.base")?.extension.version).toBe("2.1.0");
  });

  test("with outside extensions off, one from another site isn't downloaded", async () => {
    host("app", [on("base")]);
    host("base");
    const pending = await prepare("app");
    asked.length = 0;
    setSetting("extensions.allowOutside", false);
    const { problems } = neededBy((await withDependencies(pending)).dependencies!);
    expect(problems[0]!.problem).toMatch(/Outside extensions are off/);
    expect(asked).toEqual([]);
  });

  test("an extension without the field installs as before", async () => {
    host("base");
    const pending = await prepare("base");
    expect(pending.dependencies).toBeUndefined();
    expect(ids(confirmInstallAll(pending, new Map(), none))).toEqual(["base"]);
  });
});

describe("Remove and Uninstall", () => {
  const extension = { id: "test.base", name: "Base" } as Parameters<typeof removeConfirm>[0];

  test("an uninstalled extension leaves its address, so projects can get it back", async () => {
    host("base");
    confirmInstall(await prepare("base"), []);
    uninstall("test.base");
    expect(catalogEntry("test.base")).toBeUndefined();
    expect(sourceOf("test.base")).toBe(`${SITE}/base.js`);
  });

  test("the questions say what would break", () => {
    expect(removeConfirm(extension, 0)).toBeUndefined();
    expect(removeConfirm(extension, 1)?.description).toMatch(/^1 block in this project uses it/);
    const quiet = { added: false, uses: 0, neededFor: [] };
    expect(uninstallConfirm(extension, quiet).description).toBeUndefined();
    const { description } = uninstallConfirm(extension, {
      added: true,
      uses: 2,
      neededFor: ["One", "Two", "Three"],
    });
    expect(description).toMatch(/2 blocks in this project use it/);
    expect(description).toMatch(/One, Two, and Three need it/);
  });

  test("what needs it is what lists it as required", async () => {
    host("app", [on("base")]);
    host("base");
    const pending = await prepare("app");
    const entry = { extension: pending.extension, running: true };
    expect(neededFor("test.base", [entry])).toEqual(["app"]);
    expect(neededFor("test.app", [entry])).toEqual([]);
    cancelInstall(pending);
  });

  test("counts blocks inside other blocks, and hats", () => {
    const use = () => b.ext("test.base", "hop", {});
    const program = b.program({
      scripts: [
        b.onStart([use(), b.repeat(b.num(2), [use()])]),
        b.onExt("test.base", "hopped", {}, []),
      ],
    });
    const project = {
      ...oneScene(createNode("Container", "Main")),
      files: [{ id: "a", name: "A", program }],
    };
    expect(blocksFrom(project, "test.base")).toBe(3);
    expect(blocksFrom(project, "test.other")).toBe(0);
  });
});
