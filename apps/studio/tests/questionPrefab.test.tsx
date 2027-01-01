// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";

vi.hoisted(() => {
  Object.assign(globalThis, {
    IS_REACT_ACT_ENVIRONMENT: true,
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    ResizeObserver: class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  });
  globalThis.CSS ??= {} as typeof CSS;
  CSS.escape ??= (text: string) => text.replace(/[^\w-]/g, "\\$&");
});
vi.mock("@tanstack/react-start/server", () => ({ getRequestHeader: () => undefined }));

const { store, editedScene } = await import("../src/project/store.ts");
const { QUESTION_SCENE } = await import("../src/project/builtInScenes.ts");
const { askedView, questionProblem } = await import("../src/project/question.ts");
const { askedIn } = await import("../src/project/runningIn.ts");
const { spawnedNode, copyPrefab } = await import("../src/project/spawned.ts");
const { dropQuestions, gameQuestions, questions } =
  await import("../src/editor/scene/questions.ts");
const { QuestionDialog } = await import("../src/editor/scene/QuestionDialog.tsx");
const { enterGroup } = await import("../src/editor/scene/groupEdit.ts");
const { findFreeChat } = await import("../src/cloud/freeChat.ts");
const { fileRows } = await import("../src/project/folders.ts");
const { fromFile, toFile } = await import("../src/project/files.ts");
const { filesToProject, projectToFiles } = await import("../src/project/git/tree.ts");
const model = await import("../src/project/model.ts");
const { oneScene } = await import("./project.ts");

const {
  allNodes,
  createNode,
  isPrefab,
  mainFile,
  mainScene,
  prefabsOf,
  runnableScenes,
  withPrefabsFolder,
} = model;

let workspaces = 0;
let root: Root;
let box: HTMLElement;

const names = () => allNodes(askedIn(store.state, editedScene(store.state))).map((n) => n.name);
const undo = () => {
  for (const entry of store.history.takeUndo())
    if (entry.kind === "project") store.applyHistory(entry, "undo");
};
const own = () => store.state.project.scenes.find((s) => s.id === QUESTION_SCENE);
const dialog = () => box.querySelector<HTMLElement>('[role="dialog"]');
const button = (text: string) =>
  [...box.querySelectorAll("button")].find((b) => b.textContent === text)!;
const input = () => box.querySelector("input")!;
const press = (el: Element, key: string) =>
  act(async () => {
    el.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  });
const type = (text: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input(), text);
    input().dispatchEvent(new Event("input", { bubbles: true }));
  });

beforeEach(async () => {
  store.setRunning(false);
  store.openWorkspace(`question-${++workspaces}`, () => oneScene(createNode("Panel", "Main")));
  store.setRunning(true);
  store.setApp({}, [], null, "scene", store.state.project.scenes[0]!.root);
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
  await act(async () => root.render(<QuestionDialog />));
});
afterEach(async () => {
  await act(async () => {
    dropQuestions();
    root.unmount();
  });
  box.remove();
  store.setRunning(false);
});

const ask = async (text = "Name?") => {
  let asked!: ReturnType<typeof gameQuestions.ask>;
  await act(async () => void (asked = gameQuestions.ask(text)));
  return asked;
};
const confirm = async (text = "Sure?") => {
  let asked!: ReturnType<typeof gameQuestions.confirm>;
  await act(async () => void (asked = gameQuestions.confirm(text)));
  return asked;
};
const edit = () => act(async () => store.setProp("built-in-dialog", "background", "#ff0000"));

describe("the dialog in the scene tree", () => {
  test("shows only the parts the question uses, with what it asks", async () => {
    await ask();
    expect(names()).toEqual(["Question", "Message", "Answer", "AskButtons", "Cancel", "OK"]);
    const view = askedView(store.state.project, store.state.asked!);
    expect(spawnedNode(store.state, view.parts.message!)?.props.text).toBe("Name?");
    await act(async () => dropQuestions());
    expect(names()).toEqual([]);
    await confirm();
    expect(names()).toEqual(["Question", "Message", "ConfirmButtons", "No", "Yes"]);
  });

  test("a double-click opens the prefab at that part, and changes nothing", async () => {
    await ask();
    const before = store.state.project;
    const { parts, root: running } = askedView(before, store.state.asked!);
    expect(copyPrefab(store.state, running.id)?.id).toBe(QUESTION_SCENE);
    act(() => void enterGroup(parts.ok!));
    expect(editedScene(store.state)?.id).toBe(QUESTION_SCENE);
    expect(store.state.selectedId).toBe("built-in-ok");
    expect(store.state.project).toBe(before);
  });

  test("a selected part is let go when the question is answered", async () => {
    await ask();
    const { parts } = askedView(store.state.project, store.state.asked!);
    act(() => store.select(parts.answer!));
    expect(store.state.selectedId).toBe(parts.answer);
    await act(async () => dropQuestions());
    expect(store.state.selectedId).toBe("");
  });

  test("the next question in line takes its place", async () => {
    const first = await ask("One");
    const second = await confirm("Two");
    expect(store.state.asked?.text).toBe("One");
    await act(async () => questions.get()[0]!.answer());
    expect(first.answer()).toBe("");
    expect(second.answer()).toBeUndefined();
    expect(store.state.asked?.text).toBe("Two");
    expect(dialog()?.textContent).toContain("Two");
  });
});

describe("the prefab", () => {
  test("is in the project only once it's changed, and undo takes it out", () => {
    const before = JSON.stringify(store.state.project);
    store.editScene(QUESTION_SCENE);
    expect(JSON.stringify(store.state.project)).toBe(before);
    expect(findFreeChat(store.state.project)).toEqual([]);
    store.setProp("built-in-ok", "text", "Send");
    expect(allNodes(own()!.root).find((n) => n.name === "OK")?.props.text).toBe("Send");
    expect(isPrefab(store.state.project, own()!)).toBe(true);
    expect(runnableScenes(store.state.project).map((s) => s.name)).toEqual(["Main"]);
    expect(mainScene(store.state.project)?.name).toBe("Main");
    undo();
    expect(JSON.stringify(store.state.project)).toBe(before);
    expect(editedScene(store.state)?.id).toBe(QUESTION_SCENE);
  });

  test("every kind of edit makes the copy", () => {
    const edits: [string, () => void][] = [
      ["rename", () => store.renameNode("built-in-ok", "Send")],
      ["delete", () => store.deleteNode("built-in-cancel")],
      ["add", () => void store.addNode("built-in-dialog", "Icon")],
      ["move", () => store.moveNode("built-in-answer", -1)],
      ["duplicate", () => void store.duplicateNode("built-in-message")],
      ["prefab", () => void store.saveAsPrefab("built-in-ask-buttons")],
      ["scene name", () => store.renameScene(QUESTION_SCENE, "Popup")],
    ];
    const before = store.state.project;
    for (const [name, change] of edits) {
      store.editScene(QUESTION_SCENE);
      change();
      expect(own(), name).toBeDefined();
      undo();
      expect(own(), name).toBeUndefined();
      expect(store.state.project.scenes).toEqual(before.scenes);
    }
  });

  test("Restore goes back to the built-in one, and can be undone", () => {
    store.editScene(QUESTION_SCENE);
    store.setProp("built-in-ok", "text", "Send");
    store.restoreQuestion();
    expect(own()).toBeUndefined();
    expect(editedScene(store.state)?.id).toBe(QUESTION_SCENE);
    undo();
    expect(own()).toBeDefined();
  });

  test("a duplicate is an ordinary prefab, after the other scenes", () => {
    const id = store.duplicateScene(QUESTION_SCENE)!;
    expect(own()).toBeUndefined();
    expect(prefabsOf(store.state.project).map((s) => s.id)).toEqual([id]);
    expect(store.state.project.scenes.at(-1)!.id).toBe(id);
  });

  test("Files lists it with the hidden files until the project has a copy", () => {
    const rows = (hidden: boolean) =>
      fileRows(store.state.project, new Set(), hidden).map((r) => r.kind);
    expect(rows(false)).not.toContain("builtIn");
    expect(rows(true)).toContain("builtIn");
    // In the Prefabs folder once there is one.
    const [project, prefabs] = withPrefabsFolder(store.state.project);
    const inFolder = (open: string[]) =>
      fileRows(project, new Set(open), true).find((r) => r.kind === "builtIn");
    expect(inFolder([prefabs])).toMatchObject({ depth: 1, parent: prefabs });
    expect(inFolder([])).toBeUndefined();
    store.setProp("built-in-ok", "text", "Send");
    expect(rows(true)).not.toContain("builtIn");
  });

  test("the copy is still the question after a save, a share, and git", () => {
    store.setProp("built-in-ok", "text", "Send");
    const { project } = store.state;
    const file = fromFile(toFile(project), "Test").project;
    const git = filesToProject(projectToFiles(project)).project;
    for (const read of [file, git]) {
      const view = askedView(read, { id: 1, kind: "ask", text: "" });
      expect(view.own).toBe(true);
      expect(allNodes(view.root).find((n) => n.id === view.parts.ok)?.props.text).toBe("Send");
    }
  });

  test("a project with only a file still runs the file", () => {
    const { project } = store.state;
    const only = {
      ...project,
      scenes: [],
      main: undefined,
      files: [{ id: "f", name: "Main", program: model.emptyProgram() }],
    };
    const changed = model.updateScene(only, QUESTION_SCENE, (s) => ({ ...s, name: "Popup" }));
    expect(changed.scenes).toHaveLength(1);
    expect(mainFile(changed)?.id).toBe("f");
    expect(mainScene(changed)).toBeUndefined();
  });
});

describe("the project's own dialog", () => {
  test("shows, takes the focus and typed text, and Enter answers", async () => {
    await edit();
    const asked = await ask();
    expect(dialog()?.style.background).toContain("rgb(255, 0, 0)");
    expect(dialog()?.getAttribute("aria-label")).toBe("Name?");
    expect(dialog()?.getAttribute("aria-modal")).toBe("true");
    expect(input().getAttribute("aria-label")).toBe("Name?");
    expect(document.activeElement).toBe(input());
    await type("Ana");
    expect(input().value).toBe("Ana");
    const { parts } = askedView(store.state.project, store.state.asked!);
    expect(spawnedNode(store.state, parts.answer!)?.props.value).toBe("Ana");
    await press(input(), "Enter");
    expect(asked.answer()).toBe("Ana");
    expect(dialog()).toBeNull();
  });

  test("OK, Cancel, Yes, No, and Escape answer", async () => {
    await edit();
    const ok = await ask();
    await type("Bo");
    await act(async () => button("OK").click());
    expect(ok.answer()).toBe("Bo");
    const cancel = await ask();
    await type("Bo");
    await act(async () => button("Cancel").click());
    expect(cancel.answer()).toBe("");
    const escape = await ask();
    await type("Bo");
    await press(input(), "Escape");
    expect(escape.answer()).toBe("");
    const yes = await confirm();
    await act(async () => button("Yes").click());
    expect(yes.answer()).toBe(true);
    const no = await confirm();
    await act(async () => button("No").click());
    expect(no.answer()).toBe(false);
    const away = await confirm();
    await press(button("No"), "Escape");
    expect(away.answer()).toBe(false);
  });

  test("the game's keys don't hear what's typed", async () => {
    await edit();
    const heard = vi.fn();
    box.addEventListener("keydown", heard);
    await ask();
    await press(input(), "a");
    await press(input(), "Escape");
    expect(heard).not.toHaveBeenCalled();
  });

  test("a change while it waits shows at once, and leaves the focus and the text alone", async () => {
    const other = document.body.appendChild(document.createElement("button"));
    await ask();
    await type("Ana");
    other.focus();
    await edit();
    await act(async () => void (await new Promise((done) => setTimeout(done, 5))));
    expect(dialog()?.style.background).toContain("rgb(255, 0, 0)");
    expect(input().value).toBe("Ana");
    expect(document.activeElement).toBe(other);
    other.remove();
  });

  test("a change that draws it again keeps the focus in the text box", async () => {
    await ask();
    expect(document.activeElement).toBe(input());
    await edit();
    expect(document.activeElement).toBe(input());
  });

  test("the focus goes back to what had it", async () => {
    await edit();
    const game = document.body.appendChild(document.createElement("div"));
    game.tabIndex = -1;
    game.focus();
    await ask();
    expect(document.activeElement).toBe(input());
    await press(input(), "Enter");
    await act(async () => void (await new Promise((done) => setTimeout(done, 5))));
    expect(document.activeElement).toBe(game);
    game.remove();
  });

  test("without a part it needs, the built-in one shows, and Problems says so", async () => {
    store.deleteNode("built-in-answer");
    expect(questionProblem(store.state.project)).toBe(
      "`ask` shows the built-in dialog, because Answer is missing or off in Question.",
    );
    const asked = await ask();
    expect(askedView(store.state.project, store.state.asked!).own).toBe(false);
    await type("Ana");
    await press(input(), "Escape");
    expect(asked.answer()).toBe("");
    await confirm();
    expect(askedView(store.state.project, store.state.asked!).own).toBe(true);
    act(() => store.setProp("built-in-yes", "enabled", false));
    expect(questionProblem(store.state.project)).toContain("Answer and Yes are missing or off");
    act(() => store.restoreQuestion());
    expect(questionProblem(store.state.project)).toBeUndefined();
  });

  test("a part made again by name counts", () => {
    store.deleteNode("built-in-answer");
    const id = store.addNode("built-in-dialog", "TextInput")!;
    store.renameNode(id, "Answer");
    expect(questionProblem(store.state.project)).toBeUndefined();
  });
});

test("the built-in dialog still answers with Enter and the buttons", async () => {
  const asked = await ask();
  expect(dialog()?.getAttribute("aria-labelledby")).toBe(box.querySelector("h2")!.id);
  expect(document.activeElement).toBe(input());
  await type("Ana");
  await act(async () => button("OK").click());
  expect(asked.answer()).toBe("Ana");
  expect(own()).toBeUndefined();
});
