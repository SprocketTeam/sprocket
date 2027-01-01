import { beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { setItemMakingRoom, timelineToStore } from "../src/project/storageRoom.ts";

let data: Map<string, string>;
const LIMIT = 100;

beforeEach(() => {
  data = new Map();
  const used = () => [...data].reduce((n, [k, v]) => n + k.length + v.length, 0);
  vi.stubGlobal("localStorage", {
    get length() {
      return data.size;
    },
    key: (i: number) => [...data.keys()][i] ?? null,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      const before = data.get(k);
      data.set(k, v);
      if (used() > LIMIT) {
        if (before === undefined) data.delete(k);
        else data.set(k, before);
        throw new DOMException("full", "QuotaExceededError");
      }
    },
    removeItem: (k: string) => void data.delete(k),
  });
});

describe("making room in storage", () => {
  test("a project save drops other projects' Timelines first, then its own", () => {
    data.set("sprocket:timeline:a", "x".repeat(30));
    data.set("sprocket:timeline:b", "x".repeat(30));
    setItemMakingRoom("sprocket:project:b", "p".repeat(30), "b");
    expect(data.has("sprocket:timeline:a")).toBe(false);
    expect(data.has("sprocket:timeline:b")).toBe(true);
    setItemMakingRoom("sprocket:project:b", "p".repeat(60), "b");
    expect(data.has("sprocket:timeline:b")).toBe(false);
    expect(data.get("sprocket:project:b")).toHaveLength(60);
  });

  test("it still throws when nothing more can go", () => {
    expect(() => setItemMakingRoom("sprocket:project:a", "p".repeat(200), "a")).toThrow();
  });

  test("a stored Timeline keeps its newest entries within the budget", () => {
    const big = "x".repeat(300_000);
    const timeline = Array.from({ length: 10 }, (_, id) => ({ id, big }));
    const stored = JSON.parse(timelineToStore(timeline)) as { id: number }[];
    expect(stored.length).toBeLessThan(10);
    expect(stored.at(-1)?.id).toBe(9);
    expect(JSON.parse(timelineToStore(timeline.slice(0, 2)))).toHaveLength(2);
  });
});
