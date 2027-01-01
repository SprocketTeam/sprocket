import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { b } from "@sprocket/lang";
import type { Project, ScriptFile } from "../src/project/model.ts";
import { projectWithSavedScript, recordSaved, scriptUnsaved } from "../src/project/savedScripts.ts";
import { oneScene } from "./project.ts";

const file = (id: string, name: string, text = ""): ScriptFile => ({
  id,
  name,
  program: b.program({}),
  ...(text && { draft: { text, base: "" } }),
});

const withFiles = (...files: ScriptFile[]): Project => ({ ...oneScene(null), files });

const edit = (project: Project, id: string, text: string): Project => ({
  ...project,
  files: project.files!.map((f) => (f.id === id ? file(id, f.name, text) : f)),
});

const get = (project: Project, id: string) => project.files!.find((f) => f.id === id)!;

beforeEach(() => {
  const data = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("saving one file", () => {
  test("a file saved alone clears only its own mark", () => {
    const saved = withFiles(file("a", "A"), file("b", "B"));
    recordSaved("w", saved);
    const now = edit(edit(saved, "a", "x"), "b", "y");
    expect(scriptUnsaved("w", get(now, "a"))).toBe(true);
    expect(scriptUnsaved("w", get(now, "b"))).toBe(true);

    const written = projectWithSavedScript("w", now, "a")!;
    recordSaved("w", written, "a");
    expect(scriptUnsaved("w", get(now, "a"))).toBe(false);
    expect(scriptUnsaved("w", get(now, "b"))).toBe(true);
  });

  test("the written project holds that file's changes and the others as last saved", () => {
    const saved = withFiles(file("a", "A"), file("b", "B"));
    recordSaved("w", saved);
    const now = edit(edit(saved, "a", "x"), "b", "y");
    const written = projectWithSavedScript("w", now, "a")!;
    expect(get(written, "a")).toEqual(get(now, "a"));
    expect(get(written, "b")).toEqual(get(saved, "b"));
  });

  test("a second file save keeps the first file saved", () => {
    const saved = withFiles(file("a", "A"), file("b", "B"));
    recordSaved("w", saved);
    const now = edit(edit(saved, "a", "x"), "b", "y");
    recordSaved("w", projectWithSavedScript("w", now, "a")!, "a");
    const second = projectWithSavedScript("w", now, "b")!;
    expect(get(second, "a")).toEqual(get(now, "a"));
    recordSaved("w", second, "b");
    expect(scriptUnsaved("w", get(now, "a"))).toBe(false);
    expect(scriptUnsaved("w", get(now, "b"))).toBe(false);
  });

  test("saving everything clears every mark", () => {
    const saved = withFiles(file("a", "A"), file("b", "B"));
    recordSaved("w", saved);
    const now = edit(edit(saved, "a", "x"), "b", "y");
    recordSaved("w", now);
    expect(scriptUnsaved("w", get(now, "a"))).toBe(false);
    expect(scriptUnsaved("w", get(now, "b"))).toBe(false);
  });

  test("a file not in the saved project can't be saved alone", () => {
    recordSaved("w", withFiles(file("a", "A")));
    expect(
      projectWithSavedScript("w", withFiles(file("a", "A"), file("c", "C")), "c"),
    ).toBeUndefined();
    expect(projectWithSavedScript("other", withFiles(file("a", "A")), "a")).toBeUndefined();
  });
});
