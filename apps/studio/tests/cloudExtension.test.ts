import { describe, expect, test, vi } from "vite-plus/test";
import type { AccountReply, ExtensionApi } from "@sprocket/lang";
import { cloudBlocks, setUsername } from "../src/cloud/blocks.ts";

// Sprocket Cloud through a fake studio: its saved data, its storage and the account's server.
function connect(server: Record<string, string>, { signedIn = true } = {}) {
  const local: Record<string, string> = {};
  const storage = new Map<string, unknown>();
  const changed: ((keys: string[]) => unknown)[] = [];
  const willRun: (() => unknown)[] = [];
  const notes: string[] = [];
  const api = {
    storage: {
      get: async (key: string) => storage.get(key) ?? null,
      set: async (key: string, value: unknown) => void storage.set(key, value),
      remove: async (key: string) => void storage.delete(key),
    },
    notify: async ({ title }: { title: string }) => void notes.push(title),
    variables: {
      read: async () => ({ project: "p1", values: { ...local } }),
      write: async (_: string, values: Record<string, string | null>) => {
        for (const [key, value] of Object.entries(values))
          if (value === null) delete local[key];
          else local[key] = value;
      },
      onDidChange: (_: string, handler: (keys: string[]) => void) => void changed.push(handler),
      onWillRun: (handler: () => unknown) => void willRun.push(handler),
    },
    account: {
      fetch: async (
        path: string,
        init: { method?: string; body?: unknown } = {},
      ): Promise<AccountReply> => {
        expect(path).toBe("/p1");
        if (!signedIn) return { status: 401 };
        if (init.method !== "POST") return { status: 200, body: { values: { ...server } } };
        const { values } = init.body as { values: Record<string, string | null> };
        for (const [key, value] of Object.entries(values))
          if (value === null) delete server[key];
          else server[key] = value;
        return { status: 200, body: { ok: true } };
      },
    },
  } as unknown as ExtensionApi;
  cloudBlocks.activate!(api);
  const set = async (key: string, value: string | null) => {
    if (value === null) delete local[key];
    else local[key] = value;
    for (const handler of changed) await handler([key]);
  };
  const run = () => Promise.all(willRun.map((handler) => handler()));
  return { local, storage, notes, set, run };
}

describe("Sprocket Cloud", () => {
  test("adds Cloud variables, needing the variables and account permissions", () => {
    expect(cloudBlocks.contributes.variables?.map((v) => v.id)).toEqual(["cloud"]);
    expect(cloudBlocks.permissions).toEqual(expect.arrayContaining(["variables", "account"]));
  });

  test("gives a project the username, or nothing signed out", () => {
    const name = () => cloudBlocks.behaviors.accountName!.run!({} as never);
    expect(name()).toBe("");
    setUsername(() => "comet_42");
    expect(name()).toBe("comet_42");
    setUsername(() => "");
  });

  test("Run brings down what another device saved, and what it removed", async () => {
    const server = { "$cloud:Store.tasks": "[1]" };
    const app = connect(server);
    app.local["$cloud:Store.old"] = '"gone"';
    await app.run();
    expect(app.local).toEqual({ "$cloud:Store.tasks": "[1]" });
  });

  test("a change goes up shortly after, and what's waiting isn't overwritten by Run", async () => {
    vi.useFakeTimers();
    try {
      const server: Record<string, string> = { "$cloud:Store.name": '"Old"' };
      const app = connect(server);
      await app.set("$cloud:Store.name", '"Ada"');
      expect(app.storage.get("pending:p1")).toEqual(["$cloud:Store.name"]);
      // Run before it's sent: it sends first, then pulls, so the new name stays.
      await app.run();
      expect(server["$cloud:Store.name"]).toBe('"Ada"');
      expect(app.local["$cloud:Store.name"]).toBe('"Ada"');
      expect(app.storage.has("pending:p1")).toBe(false);
      await app.set("$cloud:Store.name", null);
      await vi.advanceTimersByTimeAsync(1000);
      expect(server).toEqual({});
    } finally {
      vi.useRealTimers();
    }
  });

  test("signed out, values stay on this device and wait, with one notice", async () => {
    const app = connect({}, { signedIn: false });
    await app.set("$cloud:Store.x", "1");
    await app.run();
    await app.run();
    expect(app.local).toEqual({ "$cloud:Store.x": "1" });
    expect(app.storage.get("pending:p1")).toEqual(["$cloud:Store.x"]);
    expect(app.notes).toEqual(["Cloud variables are only on this device"]);
  });
});
