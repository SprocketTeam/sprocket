import { beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { allScripts, emptyProgram, updateScript, type Project } from "../src/project/model.ts";
import { sampleProject } from "../src/project/sample.ts";
import {
  projectUnsaved,
  recordOpened,
  recordSaved,
  sameCode,
  scriptUnsaved,
} from "../src/project/savedScripts.ts";
import { setSetting } from "../src/settings.ts";

beforeEach(() => {
  setSetting("files.unsaved", "code");
  const data = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  });
});

describe("unsaved scripts", () => {
  test("only a script changed since the save counts as unsaved", () => {
    const sample = sampleProject();
    const project = {
      ...sample,
      files: [...sample.files!, { id: "f1", name: "helpers", program: emptyProgram(), layout: {} }],
    };
    const [first, second] = allScripts(project).map((r) => r.script);
    expect(scriptUnsaved("w", first!)).toBeUndefined();
    recordSaved("w", project);
    expect(scriptUnsaved("w", first!)).toBe(false);
    const edited = updateScript(project, first!.id, (s) => ({
      ...s,
      name: `${s.name}2`,
    }));
    const scripts = allScripts(edited).map((r) => r.script);
    expect(scriptUnsaved("w", scripts[0]!)).toBe(true);
    expect(scriptUnsaved("w", scripts[1]!)).toBe(false);
    expect(second).toBe(scripts[1]);
  });

  test("typed text that doesn't read yet counts as a change", () => {
    const project = sampleProject();
    const [first] = allScripts(project).map((r) => r.script);
    recordSaved("typed", project);
    const typed = { ...first!, draft: { text: "let x = ", base: "" } };
    expect(scriptUnsaved("typed", typed)).toBe(true);
  });

  test("the same program with its keys in another order is unchanged", () => {
    const project = sampleProject();
    const [first] = allScripts(project).map((r) => r.script);
    recordSaved("order", project);
    const reordered = JSON.parse(JSON.stringify(first), (_, v: unknown) =>
      v && typeof v === "object" && !Array.isArray(v)
        ? Object.fromEntries(Object.entries(v).reverse())
        : v,
    ) as typeof first;
    expect(scriptUnsaved("order", reordered!)).toBe(false);
  });

  const move = (project: Project, id: string) =>
    updateScript(project, id, (s) => ({ ...s, layout: { ...s.layout, moved: { x: 1, y: 2 } } }));
  const firstOf = (project: Project) => allScripts(project)[0]!.script;

  test("moved blocks count only when the setting says so, right away", () => {
    const project = sampleProject();
    recordSaved("moved", project);
    const moved = move(project, firstOf(project).id);
    expect(sameCode(project, moved)).toBe(true);
    expect(scriptUnsaved("moved", firstOf(moved))).toBe(false);
    setSetting("files.unsaved", "positions");
    expect(scriptUnsaved("moved", firstOf(moved))).toBe(true);
    setSetting("files.unsaved", "code");
    expect(scriptUnsaved("moved", firstOf(moved))).toBe(false);
  });

  test("new block ids aren't a change; a changed comment is", () => {
    const program = (id: string, text: string) => ({
      ...emptyProgram(),
      scripts: [{ id, event: { kind: "started" as const }, body: [] }],
      notes: { [id]: text },
    });
    const project = sampleProject();
    const { id } = firstOf(project);
    const as = (blockId: string, text: string) =>
      updateScript(project, id, (s) => ({ ...s, program: program(blockId, text) }));
    expect(sameCode(as("a", "Hi"), as("b", "Hi"))).toBe(true);
    expect(sameCode(as("a", "Hi"), as("a", "Bye"))).toBe(false);
  });

  test("a project's moved mark counts by the setting", () => {
    const entry = { id: "p", name: "P", created: 0, opened: 0, modified: 0 };
    expect(projectUnsaved({ ...entry, unsaved: true })).toBe(true);
    expect(projectUnsaved({ ...entry, moved: true })).toBe(false);
    setSetting("files.unsaved", "positions");
    expect(projectUnsaved({ ...entry, moved: true })).toBe(true);
  });

  test("marks saved by an older version still match, and only a changed script shows", () => {
    const sample = sampleProject();
    const file = { id: "f1", name: "helpers", program: emptyProgram(), layout: {} };
    const project = { ...sample, files: [...sample.files!, file] };
    const sorted = (value: unknown) =>
      JSON.stringify(value, (_, v: unknown) =>
        v && typeof v === "object" && !Array.isArray(v)
          ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)))
          : v,
      );
    const old = allScripts(project).map(({ script: s }) => {
      const text = sorted([s.name, s.program, s.layout ?? {}, null]);
      let hash = 0x811c9dc5;
      for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
      return [s.id, `${text.length}:${(hash >>> 0).toString(36)}`];
    });
    localStorage.setItem("sprocket:saved-scripts:old", JSON.stringify(Object.fromEntries(old)));
    const now = updateScript(project, "f1", (s) => ({ ...s, name: "changed" }));
    recordOpened("old", now, { unsaved: true });
    const { id } = firstOf(project);
    expect(scriptUnsaved("old", firstOf(now))).toBe(false);
    expect(scriptUnsaved("old", firstOf(move(now, id)))).toBe(false);
    expect(scriptUnsaved("old", now.files!.at(-1)!)).toBe(true);
    expect(scriptUnsaved("old", file)).toBe(false);
  });

  test("a project reopened with only moved blocks keeps the positions it was saved with", () => {
    const project = sampleProject();
    recordSaved("reopened", project);
    const moved = move(project, firstOf(project).id);
    recordOpened("reopened", moved, { moved: true });
    expect(scriptUnsaved("reopened", firstOf(moved))).toBe(false);
    setSetting("files.unsaved", "positions");
    expect(scriptUnsaved("reopened", firstOf(moved))).toBe(true);
    expect(scriptUnsaved("reopened", firstOf(project))).toBe(false);
  });
});
