import { CompletionContext, type CompletionResult } from "@codemirror/autocomplete";
import { EditorState } from "@codemirror/state";
import { describe, expect, test } from "vite-plus/test";
import { symbolSource, type CodeSymbols } from "../src/editor/scene/intellisense.ts";
import { scriptSymbols } from "../src/editor/scene/symbols.ts";
import { allScripts } from "../src/project/model.ts";
import { store } from "../src/project/store.ts";
import { TEMPLATES } from "../src/project/templates.ts";

function player() {
  const template = TEMPLATES.find((t) => t.id === "platformer")!;
  store.openWorkspace("script-symbols-test", template.make);
  const { script } = allScripts(store.state.project).find((r) => r.script.name === "Player")!;
  const analysis = store.state.analyses[script.id]!;
  return { symbols: scriptSymbols(store.state.project, script.id, analysis)!, analysis };
}

describe("The TypeScript view's symbols", () => {
  test("built-ins read as the view prints them, with their docs", () => {
    const { symbols } = player();
    const log = symbols.members.get("console")?.find((s) => s.name === "log");
    expect(log).toMatchObject({ kind: "method", detail: "(text): void", origin: "Intrinsic" });
    expect(log?.doc).toMatch(/console/);
    expect(symbols.members.get("[]")?.map((s) => s.name)).toEqual(
      expect.arrayContaining(["length", "push", "includes"]),
    );
    expect(symbols.members.get("string")?.map((s) => s.name)).toContain("length");
    expect(symbols.members.get("string")?.map((s) => s.name)).not.toContain("push");
    expect(symbols.global.find((s) => s.name === "randomInt")?.kind).toBe("function");
  });

  test("a game script's own variables are reached through this", () => {
    const { symbols, analysis } = player();
    const field = /\n  (?:public|private) (\w+)/.exec(analysis.text.code)![1]!;
    const own = symbols.global.find((s) => s.name === field);
    expect(own).toMatchObject({ insert: `this.${field}`, declared: true });
    const cls = /class (\w+)/.exec(analysis.text.code)![1]!;
    const owner = symbols.ownerOf("this", cls)!;
    const names = symbols.members.get(owner)!.map((s) => s.name);
    expect(names).toContain(field);
    // The node's own props, with the docs the Inspector shows.
    const x = symbols.members.get(owner)!.find((s) => s.name === "position");
    expect(x?.doc).toBeTruthy();
    expect(symbols.members.get(x!.of!)?.map((s) => s.name)).toEqual(["x", "y"]);
  });

  test("the scene's nodes, with their type", () => {
    const { symbols } = player();
    const node = symbols.global.find((s) => s.kind === "node");
    expect(node?.detail).toBeTruthy();
    expect(symbols.members.get(node!.of!)?.length).toBeGreaterThan(0);
  });
});

describe("Completing a member in the TypeScript view", () => {
  const symbols: CodeSymbols = {
    global: [{ name: "Store", kind: "node", of: "node:Store" }],
    types: [],
    members: new Map([["node:Store", [{ name: "userName", kind: "property" }]]]),
    ownerOf: (name) => (name === "Store" ? "node:Store" : undefined),
  };
  const complete = (code: string) =>
    symbolSource(() => symbols)(
      new CompletionContext(EditorState.create({ doc: code }), code.length, false),
    ) as CompletionResult | null;

  test("offers an autoload's variables after its name, in any case", () => {
    for (const code of ["let a = Store.user", "let a = store.user", "print(store."]) {
      const result = complete(code);
      expect(result?.options.map((o) => o.label)).toEqual(["userName"]);
      expect(result?.from).toBe(code.indexOf(".") + 1);
    }
    expect(complete("let a = Nope.user")).toBeNull();
  });
});
