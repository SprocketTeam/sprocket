import { typescript, type CodeStyle, type PrintResult } from "@sprocket/lang";
import { getSetting } from "../settings.ts";
import {
  allScripts,
  findScript,
  sceneInfo,
  updateScript,
  type NodeScript,
  type Project,
  type ScriptRef,
} from "./model.ts";
import type { Analysis } from "./store.ts";

// How someone laid out a script's code is its draft: text that reads as the script's blocks, but
// isn't what they'd print as. Changing the blocks changes that text and keeps its layout (ADR 0098).

export const codeStyle = (): CodeStyle => ({
  spaceBlocks: getSetting("code.spaceBlocks"),
  shortIfs: getSetting("code.shortIfs"),
  semicolons: getSetting("code.semicolons"),
  singleQuotes: getSetting("code.singleQuotes"),
});

type Draft = NonNullable<NodeScript["draft"]>;

// The typed text of what a script was lately, so undoing a change to its blocks brings it back exactly.
const recent = new Map<string, Map<string, string>>();
const MOST_RECENT = 40;

function remember(id: string, { base, text }: Draft) {
  const texts = recent.get(id) ?? new Map<string, string>();
  recent.set(id, texts);
  texts.delete(base);
  texts.set(base, text);
  if (texts.size > MOST_RECENT) texts.delete(texts.keys().next().value!);
}

/** Brings each script's typed text up to its blocks. `typing` is the script whose text the blocks came from. */
export function keepLayouts(
  before: Project,
  project: Project,
  analyses: Record<string, Analysis>,
  typing?: string,
): Project {
  let next = project;
  for (const ref of allScripts(project)) {
    const { id, draft, program } = ref.script;
    const analysis = analyses[id];
    if (!draft || !analysis || draft.base === analysis.plain) continue;
    const same = id === typing || findScript(before, id)?.script.program === program;
    if (id !== typing) remember(id, draft);
    const text =
      id === typing
        ? draft.text
        : (recent.get(id)?.get(analysis.plain) ?? reformatted(project, ref, draft, analysis));
    // Text that doesn't read yet is still being typed, unless its blocks changed under it.
    const kept = text ?? (same ? draft.text : undefined);
    next = updateScript(next, id, (s) => {
      const { draft: _, ...rest } = s;
      if (kept === undefined || kept === analysis.text.code) return rest;
      return { ...rest, draft: { text: kept, base: analysis.plain } };
    });
  }
  return next;
}

function reformatted(
  project: Project,
  { scene, node, script }: ScriptRef,
  draft: Draft,
  analysis: Analysis,
) {
  return typescript.reformat!(draft.text, script.program, {
    scene: sceneInfo(project, scene, node),
    className: script.name,
    asyncFunctions: analysis.checked.asyncFunctions,
    style: codeStyle(),
  });
}

/** The typed text, while it's for the blocks as they are now. */
export const liveDraft = (script: NodeScript | undefined, analysis: Analysis | undefined) =>
  script?.draft && script.draft.base === analysis?.plain ? script.draft : undefined;

const read = new WeakMap<Draft, PrintResult>();

/** A script's code as its Code view shows it: as typed, or as it prints. */
export function shownText(
  project: Project,
  scriptId: string,
  analysis: Analysis | undefined,
): PrintResult | undefined {
  const ref = findScript(project, scriptId);
  const draft = liveDraft(ref?.script, analysis);
  if (!ref || !draft) return analysis?.text;
  const known = read.get(draft);
  if (known) return known;
  const result = typescript.parse!(draft.text, {
    scene: sceneInfo(project, ref.scene, ref.node),
    className: ref.script.name,
    previous: ref.script.program,
  });
  if (result.problem) return analysis?.text;
  const starts = [0];
  for (let i = 0; i < draft.text.length; i++) if (draft.text[i] === "\n") starts.push(i + 1);
  const lineAt = (offset: number) => starts.findLastIndex((start) => start <= offset) + 1;
  const shown = {
    code: draft.text,
    lines: new Map([...result.units].map(([id, { from }]) => [id, lineAt(from)])),
  };
  read.set(draft, shown);
  return shown;
}
