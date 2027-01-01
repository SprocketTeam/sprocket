import * as Blockly from "blockly/core";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { registerBlocks } from "../src/blocks/definitions.ts";
import { programToState, stateToProgram, type WorkspaceState } from "../src/blocks/serialize.ts";
import { unsavedFile } from "../src/editor/projects/leave.ts";
import { addProject, findEntry, loadProject } from "../src/project/files.ts";
import { allScripts, findScript } from "../src/project/model.ts";
import {
  projectUnsaved,
  projectWithSavedScript,
  scriptUnsaved,
} from "../src/project/savedScripts.ts";
import { store } from "../src/project/store.ts";
import { TEMPLATES } from "../src/project/templates.ts";
import { setSetting } from "../src/settings.ts";

registerBlocks();

function open(id: string) {
  const template = TEMPLATES.find((t) => t.id === id)!;
  const workspace = addProject(template.make(), id, "Game.sprocket");
  store.openWorkspace(workspace, template.make);
  return workspace;
}

const scriptOf = (id: string) => findScript(store.state.project, id)!.script;

// What the block canvas does when it opens: loads, adopts what it reads, then reads once more.
function openCanvas(id: string) {
  const script = scriptOf(id);
  const canvas = new Blockly.Workspace();
  Blockly.serialization.workspaces.load(programToState(script.program, script.layout), canvas);
  const read = () => {
    const state = Blockly.serialization.workspaces.save(canvas) as WorkspaceState;
    return stateToProgram(state, scriptOf(id).program);
  };
  const first = read();
  store.adoptCanvas(id, first.program, first.layout);
  const { program, layout, aliases, loose } = read();
  store.setScript(id, program, layout, aliases, loose);
  canvas.dispose();
}

function moveFirst(id: string) {
  const { program, layout } = scriptOf(id);
  const [top] = Object.keys(layout!);
  store.setScript(id, program, { ...layout, [top!]: { x: 900, y: 900 } }, new Map(), []);
  return top!;
}

const withBlocks = () =>
  allScripts(store.state.project).find(({ script }) => script.program.functions.length)!.script.id;

beforeEach(() => setSetting("files.unsaved", "positions"));
afterEach(() => setSetting("files.unsaved", "code"));

describe("opening a script", () => {
  test.each(TEMPLATES.map((t) => t.id))("changes nothing in the %s template", (id) => {
    const workspace = open(id);
    const steps = store.state.timeline.length;
    for (const { script } of allScripts(store.state.project)) {
      openCanvas(script.id);
      expect(scriptUnsaved(workspace, scriptOf(script.id)), script.name).toBe(false);
    }
    expect(projectUnsaved(findEntry(workspace))).toBe(false);
    expect(store.state.timeline.length).toBe(steps);
  });
});

describe("moving a block", () => {
  test("is kept in the project without a mark, unless positions count", () => {
    const workspace = open("tasks");
    const id = withBlocks();
    openCanvas(id);
    setSetting("files.unsaved", "code");
    const steps = store.state.timeline.length;
    const top = moveFirst(id);
    expect(store.state.timeline.length).toBeGreaterThan(steps);
    expect(scriptUnsaved(workspace, scriptOf(id))).toBe(false);
    expect(unsavedFile()).toBeUndefined();
    store.flushSave();
    expect(findScript(loadProject(workspace)!, id)!.script.layout![top]).toEqual({
      x: 900,
      y: 900,
    });
    expect(findEntry(workspace)).toMatchObject({ moved: true });

    setSetting("files.unsaved", "positions");
    expect(scriptUnsaved(workspace, scriptOf(id))).toBe(true);
    expect(unsavedFile()).toBe("Game.sprocket");
    store.markSaved("Game.sprocket");
    expect(unsavedFile()).toBeUndefined();
    expect(scriptUnsaved(workspace, scriptOf(id))).toBe(false);
  });

  test("then changing code marks the project unsaved, until it's written", () => {
    const workspace = open("tasks");
    const id = withBlocks();
    openCanvas(id);
    setSetting("files.unsaved", "code");
    moveFirst(id);
    const { program, layout } = scriptOf(id);
    store.setScript(id, { ...program, functions: [] }, layout!, new Map(), []);
    expect(findEntry(workspace)?.unsaved).toBe(true);
    const written = store.state.project;
    store.setScript(id, program, layout!, new Map(), []);
    store.markSaved("Game.sprocket", written);
    expect(unsavedFile()).toBe("Game.sprocket");
    store.markSaved("Game.sprocket");
    expect(unsavedFile()).toBeUndefined();
  });

  test("saving one script leaves only the others' moved blocks", () => {
    const workspace = open("tasks");
    const [first, second] = allScripts(store.state.project)
      .filter(({ script }) => script.program.functions.length)
      .map(({ script }) => script.id);
    openCanvas(first!);
    openCanvas(second!);
    moveFirst(second!);
    const { program, layout } = scriptOf(first!);
    store.setScript(first!, { ...program, functions: [] }, layout!, new Map(), []);
    const written = projectWithSavedScript(workspace, store.state.project, first!)!;
    store.markFileSaved("Game.sprocket", first!, written);
    expect(findEntry(workspace)).toMatchObject({ unsaved: false, moved: true });
    expect(scriptUnsaved(workspace, scriptOf(first!))).toBe(false);
    expect(scriptUnsaved(workspace, scriptOf(second!))).toBe(true);
  });
});
