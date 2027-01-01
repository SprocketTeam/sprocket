import { beforeEach, describe, expect, test, vi } from "vite-plus/test";
import {
  clearSaved,
  copySaved,
  copySavedKeys,
  onSavedDataChange,
  savedData,
} from "../src/editor/projects/storage.ts";

const put = (workspace: string, key: string, value: unknown) =>
  localStorage.setItem(`sprocket:data:${workspace}:${key}`, JSON.stringify(value));

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    key: (i) => [...data.keys()][i] ?? null,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, String(v)),
    removeItem: (k) => void data.delete(k),
    clear: () => data.clear(),
  };
}

beforeEach(() => {
  vi.stubGlobal("localStorage", memoryStorage());
});

describe("Saved Data", () => {
  test("lists a project's keys by store, and only that project's", () => {
    put("w1", "goals:b", 2);
    put("w1", "goals:a", "one");
    put("w1", "scores:top", [1, 2]);
    put("w2", "goals:x", true);
    expect(savedData("w1")).toEqual([
      { store: "goals", key: "a", raw: '"one"' },
      { store: "goals", key: "b", raw: "2" },
      { store: "scores", key: "top", raw: "[1,2]" },
    ]);
  });

  test("clears one key, one store, or everything, and says so", () => {
    put("w3", "goals:a", 1);
    put("w3", "goals:b", 2);
    put("w3", "scores:top", 3);
    put("w4", "goals:a", 1);
    let changes = 0;
    const stop = onSavedDataChange(() => changes++);
    clearSaved("w3", "goals", "a");
    expect(savedData("w3").map((e) => `${e.store}:${e.key}`)).toEqual(["goals:b", "scores:top"]);
    clearSaved("w3", "goals");
    expect(savedData("w3").map((e) => e.store)).toEqual(["scores"]);
    clearSaved("w3");
    expect(savedData("w3")).toEqual([]);
    expect(savedData("w4")).toHaveLength(1);
    expect(changes).toBe(3);
    stop();
  });

  test("a renamed store's data is copied to the new name, without overwriting", () => {
    put("w5", "goals:a", 1);
    put("w5", "goals:b", 2);
    put("w5", "aims:b", 9);
    copySaved("w5", "goals", "aims");
    expect(savedData("w5").map((e) => `${e.store}:${e.key}=${e.raw}`)).toEqual([
      "aims:a=1",
      "aims:b=9",
      "goals:a=1",
      "goals:b=2",
    ]);
  });

  test("a renamed saved variable's value is copied to its new key, without overwriting", () => {
    put("w6", "$saved:Player.best", 7);
    put("w6", "$saved:Player.lives", 3);
    put("w6", "$saved:Player.hearts", 5);
    copySavedKeys("w6", [
      ["$saved:Player.best", "$saved:Player.top"],
      ["$saved:Player.lives", "$saved:Player.hearts"],
    ]);
    const raw = (key: string) => savedData("w6").find((e) => e.key === key)?.raw;
    expect(raw("Player.top")).toBe("7");
    expect(raw("Player.best")).toBe("7");
    expect(raw("Player.hearts")).toBe("5");
  });
});
