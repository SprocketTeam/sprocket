import { beforeEach, describe, expect, test, vi } from "vite-plus/test";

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

const { confirmInstall, fromFile, grantsOf, prepareFromFile, prepareFromUrl, catalogEntry } =
  await import("../src/extensions/installed.ts");

const CODE = `Sprocket.register({
  id: "test.file",
  name: "From a file",
  version: "1.0.0",
  publisher: "Test",
  description: "",
  permissions: ["storage", "network"],
  granularPermissions: true,
  contributes: {},
});`;

beforeEach(() => data.clear());

describe("importing an extension", () => {
  test("a file isn't an outside URL; an https link from elsewhere is", () => {
    expect(fromFile("hello.js")).toBe(true);
    expect(fromFile("https://example.com/hello.js")).toBe(false);
    expect(fromFile("/extensions/hello.js")).toBe(false);
  });

  test("a URL from another site needs outside extensions on", async () => {
    await expect(prepareFromUrl("https://example.com/hello.js")).rejects.toThrow(/Outside/);
  });

  test("a file imports with outside extensions off, and can run without the sandbox", async () => {
    const pending = await prepareFromFile(new File([CODE], "hello.js"), { unsandboxed: true });
    expect(pending.unsandboxed).toBe(true);
    expect(pending.extension.id).toBe("test.file");
    confirmInstall(pending, []);
    const saved = JSON.parse(data.get("sprocket:extensions")!) as { unsandboxed?: boolean }[];
    expect(saved[0]!.unsandboxed).toBe(true);
    expect(catalogEntry("test.file")?.unsandboxed).toBe(true);
    // Nothing outside the sandbox can be held back, so it gets what it asked for.
    expect(grantsOf("test.file")).toEqual(["storage", "network"]);
  });
});
