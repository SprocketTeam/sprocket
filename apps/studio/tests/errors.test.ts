import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import {
  clearSnapshot,
  findSnapshot,
  keepSnapshot,
  snapshotInMemory,
  type Snapshot,
  type SnapshotBackend,
  type SnapshotPlace,
} from "../src/errors/recovery.ts";
import { protection, protectWork, setSnapshotBackends } from "../src/errors/protect.ts";
import { buildReport, cleanStack, MAX_REPORT_URL, redact } from "../src/errors/report.ts";
import { sampleProject } from "../src/project/sample.ts";
import { store } from "../src/project/store.ts";

function fakeBackend(place: SnapshotPlace, fails = false) {
  const kept = new Map<string, Snapshot>();
  const backend: SnapshotBackend = {
    place,
    write: async (s) => {
      if (fails) throw new Error(`${place} is full`);
      kept.set(s.workspace, s);
    },
    read: async (w) => kept.get(w),
    remove: async (w) => void kept.delete(w),
  };
  return { backend, kept };
}

const snapshot = (workspace: string, time = Date.now()): Snapshot => ({
  workspace,
  project: { ...sampleProject(), name: "Secret Diary" },
  time,
  reason: "test",
});

describe("Emergency snapshots", () => {
  test("go to IndexedDB first", async () => {
    const idb = fakeBackend("indexeddb");
    const local = fakeBackend("localstorage");
    expect(await keepSnapshot(snapshot("a"), [idb.backend, local.backend])).toBe("indexeddb");
    expect(idb.kept.has("a")).toBe(true);
    expect(local.kept.has("a")).toBe(false);
  });

  test("fall back to localStorage when IndexedDB fails", async () => {
    const idb = fakeBackend("indexeddb", true);
    const local = fakeBackend("localstorage");
    expect(await keepSnapshot(snapshot("b"), [idb.backend, local.backend])).toBe("localstorage");
    expect(local.kept.has("b")).toBe(true);
  });

  test("stay in memory when nothing else takes them", async () => {
    const idb = fakeBackend("indexeddb", true);
    const local = fakeBackend("localstorage", true);
    expect(await keepSnapshot(snapshot("c"), [idb.backend, local.backend])).toBe("memory");
    expect(snapshotInMemory("c")?.project.name).toBe("Secret Diary");
  });

  test("the newest copy is found, and clearing removes every copy", async () => {
    const idb = fakeBackend("indexeddb");
    const local = fakeBackend("localstorage");
    await idb.backend.write(snapshot("d", 1000));
    await local.backend.write(snapshot("d", 2000));
    expect((await findSnapshot("d", [idb.backend, local.backend]))?.time).toBe(2000);
    await clearSnapshot("d", [idb.backend, local.backend]);
    expect(await findSnapshot("d", [idb.backend, local.backend])).toBeUndefined();
  });
});

describe("Protecting work", () => {
  const values = new Map<string, string>();
  let full = false;
  const idb = fakeBackend("indexeddb");
  let workspaces = 0;

  beforeEach(() => {
    values.clear();
    full = false;
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => values.get(k) ?? null,
      setItem: (k: string, v: string) => {
        if (full && k.startsWith("sprocket:project:")) throw new Error("QuotaExceededError");
        values.set(k, v);
      },
      removeItem: (k: string) => values.delete(k),
      clear: () => values.clear(),
      key: (i: number) => [...values.keys()][i] ?? null,
      get length() {
        return values.size;
      },
    });
    setSnapshotBackends([idb.backend]);
    store.openWorkspace(`protect-test-${++workspaces}`, sampleProject);
  });

  afterEach(() => {
    setSnapshotBackends(undefined);
    vi.unstubAllGlobals();
  });

  test("writes the pending debounced save right away", () => {
    store.renameProject("Flushed");
    const key = `sprocket:project:${store.state.workspace}`;
    expect(values.has(key)).toBe(false);
    expect(protectWork("test").state).toBe("saved");
    expect(JSON.parse(values.get(key)!).name).toBe("Flushed");
  });

  test("keeps a snapshot when the save throws", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    full = true;
    store.renameProject("Unsaveable");
    expect(protectWork("test").state).toBe("backing-up");
    await vi.waitFor(() => expect(protection().state).toBe("backed-up"));
    const kept = idb.kept.get(store.state.workspace);
    expect(kept?.project.name).toBe("Unsaveable");
  });

  test("a later save that works clears this session's snapshot", async () => {
    full = true;
    store.renameProject("Later");
    protectWork("test");
    await vi.waitFor(() => expect(idb.kept.has(store.state.workspace)).toBe(true));
    full = false;
    expect(protectWork("test").state).toBe("saved");
    await vi.waitFor(() => expect(idb.kept.has(store.state.workspace)).toBe(false));
  });
});

describe("Problem reports", () => {
  const base = {
    route: "/lesson/variables?project=Secret#x",
    userAgent: "Mozilla/5.0 (Macintosh) TestBrowser/1.0",
    time: new Date("2026-11-06T12:00:00Z"),
    version: "0.0.0 (abc1234)",
  };

  test("include the message, environment and route path, and file a bug", () => {
    const error = new Error("Cannot read properties of undefined");
    const report = buildReport({ ...base, error, where: "Inspector panel" });
    const url = new URL(report.url);
    expect(url.origin + url.pathname).toBe("https://github.com/SprocketTeam/sprocket/issues/new");
    expect(url.searchParams.get("labels")).toBe("bug");
    expect(url.searchParams.get("title")).toBe("Crash: Cannot read properties of undefined");
    const body = url.searchParams.get("body")!;
    expect(body).toContain("Cannot read properties of undefined");
    expect(body).toContain("0.0.0 (abc1234)");
    expect(body).toContain("TestBrowser/1.0");
    expect(body).toContain("2026-11-06T12:00:00.000Z");
    expect(body).toContain("- Route: /lesson/variables\n");
    expect(body).toContain("Inspector panel");
    expect(body).not.toContain("Secret");
  });

  test("leave out names from the user's project", () => {
    const error = new Error('Script "Secret Diary" has no node "playerHealth"');
    const report = buildReport({
      ...base,
      error,
      redact: ["Secret Diary", "playerHealth", "x"],
    });
    expect(report.url).not.toContain("Secret");
    expect(report.url).not.toContain("playerHealth");
    expect(report.body).toContain('Script "<name>" has no node "<name>"');
  });

  test("redact matches whole names only", () => {
    expect(redact("count and counter", ["count"])).toBe("<name> and counter");
  });

  test("stacks keep frames only, without origins or queries", () => {
    const stack = [
      "Error: Secret message line",
      "    at Inspector (http://localhost:3001/src/editor/panels/InspectorPanel.tsx?t=1730900000:12:5)",
      "    at render@https://studio.example.com/assets/index-abc.js:1:200",
    ].join("\n");
    expect(cleanStack(stack)).toEqual([
      "at Inspector (/src/editor/panels/InspectorPanel.tsx:12:5)",
      "at render@/assets/index-abc.js:1:200",
    ]);
  });

  test("trim the stack to stay under the URL limit", () => {
    const error = new Error("Deep recursion");
    error.stack = [
      "Error: Deep recursion",
      ...Array.from(
        { length: 400 },
        (_, i) =>
          `    at someVeryLongFunctionName${i} (http://localhost:3001/src/some/long/path/file${i}.tsx:${i}:1)`,
      ),
    ].join("\n");
    const componentStack = Array.from(
      { length: 200 },
      (_, i) => `\n    at Component${i} (http://localhost:3001/src/c${i}.tsx:1:1)`,
    ).join("");
    const report = buildReport({ ...base, error, componentStack });
    expect(report.url.length).toBeLessThanOrEqual(MAX_REPORT_URL);
    expect(report.body).toContain("someVeryLongFunctionName0 ");
    expect(report.body).not.toContain("someVeryLongFunctionName399");
  });

  test("a huge message is cut too", () => {
    const report = buildReport({ ...base, error: new Error("x".repeat(20_000)) });
    expect(report.url.length).toBeLessThanOrEqual(MAX_REPORT_URL);
  });

  test("never include the project itself", () => {
    const project = { ...sampleProject(), name: "Secret Diary" };
    const report = buildReport({ ...base, error: new Error("boom"), redact: [project.name] });
    expect(report.body).not.toContain(JSON.stringify(project).slice(0, 40));
    expect(report.body).not.toContain("Secret Diary");
  });
});

describe("Load failures", () => {
  test("match only the errors a failed download throws", async () => {
    const { isLoadFailure, isLoadMessage } = await import("../src/errors/loadFailure.ts");
    for (const message of [
      "Failed to fetch dynamically imported module: https://sprocket.app/assets/a.js",
      "error loading dynamically imported module: https://sprocket.app/assets/a.js",
      "Importing a module script failed.",
      "Unable to preload CSS for /assets/a.css",
    ])
      expect(isLoadFailure(new TypeError(message))).toBe(true);
    for (const message of [
      "Failed to fetch",
      "fetch failed",
      "Cannot read properties of undefined (reading 'x')",
      "Loading chunk 3 failed",
      "My program: Failed to fetch dynamically imported module",
    ])
      expect(isLoadMessage(message)).toBe(false);
    expect(isLoadFailure("Importing a module script failed.")).toBe(false);
  });

  test("boot script is valid JavaScript", async () => {
    const { BOOT_SCRIPT } = await import("../src/errors/loadFailure.ts");
    const { Script } = await import("node:vm");
    expect(() => new Script(BOOT_SCRIPT)).not.toThrow();
  });
});
