// @vitest-environment jsdom
import { EditorView, runScopeHandlers } from "@codemirror/view";
import { afterEach, beforeAll, describe, expect, test, vi } from "vite-plus/test";
import { diffLines } from "../src/project/changes.ts";
import {
  createCodeView,
  createDiffView,
  showCode,
  showDiff,
  type CodeHandlers,
} from "../src/editor/scene/codeView.ts";
import { askForSuggestions } from "../src/editor/scene/intellisense.ts";

vi.hoisted(() => {
  globalThis.matchMedia ??= () =>
    ({ matches: false, addEventListener() {}, removeEventListener() {} }) as never;
});

beforeAll(() => {
  const rect = () => new DOMRect(0, 0, 0, 0);
  Range.prototype.getBoundingClientRect = rect;
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
});

let view: EditorView;
afterEach(() => view.destroy());

const CODE = "let score = 0;\nscore += 1;\nscore += 2;";

function open(editable: boolean, handlers: Partial<CodeHandlers> = {}) {
  const all: CodeHandlers = { clickLine: () => {}, clickGutter: () => {}, ...handlers };
  view = createCodeView(document.body, CODE, "Code", () => all, editable);
  return view;
}

const press = (key: string, init: KeyboardEventInit = {}) =>
  runScopeHandlers(view, new KeyboardEvent("keydown", { key, ...init }), "editor");
const caret = () => view.state.doc.lineAt(view.state.selection.main.head).number;

describe("read-only code", () => {
  test("has a caret that the keys move, and a current line", () => {
    open(false);
    expect(view.contentDOM.getAttribute("contenteditable")).toBe("true");
    expect(view.dom.querySelectorAll(".cm-activeLine")).toHaveLength(1);
    expect(view.dom.querySelectorAll(".cm-activeLineGutter").length).toBeGreaterThan(0);
    press("End", { ctrlKey: true });
    expect(caret()).toBe(3);
    press("a", { ctrlKey: true });
    expect(view.state.selection.main.to - view.state.selection.main.from).toBe(CODE.length);
  });

  test("selects the next match, like the editor", () => {
    open(false);
    view.dispatch({ selection: { anchor: 4, head: 9 } });
    press("d", { ctrlKey: true });
    expect(view.state.selection.ranges).toHaveLength(2);
  });

  test("can't be changed", () => {
    open(false);
    for (const key of ["Enter", "Backspace", "Delete"]) press(key);
    press("/", { ctrlKey: true });
    expect(view.state.doc.toString()).toBe(CODE);
  });
});

describe("asking for suggestions", () => {
  const message = () => view.dom.querySelector("[role=status]")?.textContent;
  const symbols = () => ({
    global: [{ name: "score", kind: "variable" as const }],
    types: [],
    members: new Map(),
    ownerOf: () => undefined,
  });

  test("says when there are none, until the caret moves", async () => {
    open(true, { symbols: symbols as never });
    showCode(view, "// a comment", {
      errors: new Map(),
      breakpoints: new Set(),
      statements: new Set(),
      squiggles: [],
    });
    view.dispatch({ selection: { anchor: 6 } });
    askForSuggestions(view);
    await vi.waitFor(() => expect(message()).toBe("No suggestions"));
    view.dispatch({ selection: { anchor: 2 } });
    expect(message()).toBeUndefined();
    askForSuggestions(view);
    await vi.waitFor(() => expect(message()).toBe("No suggestions"));
    press("Escape");
    expect(message()).toBeUndefined();
  });

  test("shows the list when there are some", async () => {
    open(true, { symbols: symbols as never });
    view.dispatch({ selection: { anchor: CODE.length } });
    askForSuggestions(view);
    await vi.waitFor(() =>
      expect(view.dom.querySelector(".cm-tooltip-autocomplete")).not.toBeNull(),
    );
    expect(message()).toBeUndefined();
  });
});

test("a diff is code to read: its text has no signs, and lines keep their color", () => {
  view = createDiffView(document.body, "Changes", false);
  showDiff(view, diffLines("a\nb\nc", "a\nx\nc"));
  expect(view.state.doc.toString().split("\n").toSorted()).toEqual(["a", "b", "c", "x"]);
  expect(view.dom.querySelector(".cm-line.cm-sp-added")?.textContent).toBe("x");
  expect(view.dom.querySelector(".cm-line.cm-sp-removed")?.textContent).toBe("b");
  expect(view.state.readOnly).toBe(true);
  press("End", { ctrlKey: true });
  expect(caret()).toBe(4);
  showDiff(view, diffLines("a", "a"));
  expect(view.dom.querySelector(".cm-sp-added")).toBeNull();
  press("f", { ctrlKey: true });
  expect(view.dom.querySelector(".cm-search")).not.toBeNull();
});
