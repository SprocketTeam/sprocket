import { typescript, type Program, type Stmt } from "@sprocket/lang";
import { afterEach, describe, expect, test } from "vite-plus/test";
import { fileText } from "../src/project/changes.ts";
import { shownText } from "../src/project/codeLayout.ts";
import { allScripts, findScript } from "../src/project/model.ts";
import { store } from "../src/project/store.ts";
import { TEMPLATES } from "../src/project/templates.ts";
import { setSetting, settingDefault } from "../src/settings.ts";

let workspaces = 0;
afterEach(() => setSetting("code.shortIfs", settingDefault("code.shortIfs")));

/** Player.ts with its typed text laid out by hand. */
function typed() {
  const template = TEMPLATES.find((t) => t.id === "platformer")!;
  store.openWorkspace(`code-layout-test-${++workspaces}`, template.make);
  const { script } = allScripts(store.state.project).find((r) => r.script.name === "Player")!;
  const { id } = script;
  const code = () => store.state.analyses[id]!.text.code;
  const text = code().replace(/ = (\d+);/, " =   $1;");
  expect(text).not.toBe(code());
  store.setDraft(id, { text, base: store.state.analyses[id]!.plain });
  return { id, text, code, now: () => findScript(store.state.project, id)!.script };
}

const deleteLast = (program: Program): Program => {
  const next = structuredClone(program);
  const body: Stmt[] = next.scripts.at(-1)!.body;
  body.pop();
  return next;
};

describe("Typed code keeps its layout", () => {
  test("when its blocks change", () => {
    const { id, now } = typed();
    store.setScript(id, deleteLast(now().program), {}, new Map(), []);
    const { draft } = now();
    expect(draft?.text).toMatch(/ =   \d+;/);
    expect(draft?.base).toBe(store.state.analyses[id]!.plain);
    // Reading it back changes nothing.
    const { program } = now();
    expect(store.applyText(id, typescript, draft!.text).problem).toBeUndefined();
    expect(now().program).toEqual(program);
  });

  test("through Undo", () => {
    const { id, text, now } = typed();
    const { program } = now();
    store.setScript(id, deleteLast(program), {}, new Map(), []);
    expect(now().draft?.text).not.toBe(text);
    store.setScript(id, program, {}, new Map(), []);
    expect(now().draft?.text).toBe(text);
  });

  test("when the script becomes blocks", () => {
    const { id, text, now } = typed();
    store.convertScript(id, "code");
    store.convertScript(id, "blocks");
    expect(now().draft?.text).toBe(text);
  });

  test("when a style in Settings changes", () => {
    const { text, code, now } = typed();
    const before = code();
    setSetting("code.shortIfs", "mixed");
    store.syncSettings();
    expect(code()).not.toBe(before);
    expect(now().draft?.text).toBe(text);
  });
});

test("text that doesn't read yet stays until its blocks change", () => {
  const { id, now } = typed();
  store.setDraft(id, { text: "class {", base: store.state.analyses[id]!.plain });
  store.renameScript(id, "Hero");
  expect(now().draft?.text).toBe("class {");
  store.rewriteScript(id, deleteLast(now().program));
  expect(now().draft).toBeUndefined();
});

test("changes and search show the code as it was typed", () => {
  const { id, text } = typed();
  const { project, analyses } = store.state;
  expect(fileText(project, id, "script")).toBe(text);
  const shown = shownText(project, id, analyses[id])!;
  expect(shown.code).toBe(text);
  const [script] = findScript(project, id)!.script.program.scripts;
  expect(shown.lines.get(script!.id)).toBe(analyses[id]!.text.lines.get(script!.id));
});
