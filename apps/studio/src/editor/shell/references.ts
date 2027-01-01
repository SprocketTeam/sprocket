import { codeName, identifierOf } from "@sprocket/lang";
import { RiEditLine } from "@remixicon/react";
import { createRequest } from "../../extensions/requests.ts";
import { kept } from "../../hot.ts";
import { provideBlocksHost } from "../../blocks/host.ts";
import { locateNode, nameProblem as nodeNameProblem } from "../../project/model.ts";
import { settleEdits } from "../../project/pendingEdits.ts";
import {
  namesBeside,
  symbolAt,
  symbolName,
  type Reference,
  type SymbolTarget,
} from "../../project/references.ts";
import { store, type Analysis } from "../../project/store.ts";
import { textViewOf } from "../canvas/find.ts";
import { nameProblem } from "../canvas/scriptDialogs.ts";
import { BLOCKS, caretBlock } from "../panels/scriptView.ts";
import { activeScriptTab, showPanel } from "./dock/dock.ts";
import { askText } from "./quickPick.ts";
import { showStatusNote } from "./statusNote.ts";

/** What the References panel lists the uses of. */
export const listedSymbol = kept(import.meta.hot, "listed", () =>
  createRequest<SymbolTarget | null>(null),
);

export const symbolWords: Record<SymbolTarget["kind"], string> = {
  node: "node",
  variable: "variable",
  function: "function",
  local: "variable",
  input: "input",
};

function symbolOf(scriptId: string, blockId: string, word?: string): SymbolTarget | undefined {
  const analysis = store.state.analyses[scriptId];
  const aliases = [...(analysis?.aliases ?? [])].filter(([, b]) => b === blockId).map(([n]) => n);
  for (const id of [blockId, ...aliases]) {
    const at = word ? (analysis?.statementOf.get(id) ?? id) : id;
    const found = symbolAt(store.state.project, scriptId, at, word);
    if (found) return found;
  }
  return undefined;
}

/** The name the caret is in or right after. */
export function wordAt(text: string, offset: number): string | undefined {
  let start = offset;
  let end = offset;
  while (start > 0 && /[\w$]/.test(text[start - 1]!)) start--;
  while (end < text.length && /[\w$]/.test(text[end]!)) end++;
  const word = text.slice(start, end);
  return word && !/^\d/.test(word) ? word : undefined;
}

function symbolHere(): SymbolTarget | undefined {
  const tab = activeScriptTab();
  if (!tab) return undefined;
  const { scriptId } = tab;
  if (tab.view === BLOCKS) {
    const at = store.state.selectedBlock;
    return at?.scriptId === scriptId ? symbolOf(scriptId, at.blockId) : undefined;
  }
  settleEdits();
  const state = textViewOf(scriptId)?.state;
  const word = state && wordAt(state.doc.toString(), state.selection.main.head);
  const blockId = caretBlock(scriptId);
  return word && blockId ? symbolOf(scriptId, blockId, word) : undefined;
}

/** Whether a script is where the keys go: F2 in a list renames what's picked there. */
export function canUseSymbol() {
  const tab = activeScriptTab();
  if (!tab) return false;
  const el = document.activeElement;
  const elsewhere =
    el && el !== document.body && !el.closest(".cm-editor, .injectionDiv, input, [role='menu']");
  if (elsewhere) return false;
  return tab.view !== BLOCKS || store.state.selectedBlock?.scriptId === tab.scriptId;
}

const NOTHING = "Select a variable, function, or node in a script first";

export function findAllReferences(target = symbolHere()) {
  if (!target) return showStatusNote(NOTHING);
  listedSymbol.set(target);
  showPanel("references");
}

export function renameSymbol(target = symbolHere()) {
  if (!target) return showStatusNote(NOTHING);
  const { project } = store.state;
  const name = symbolName(project, target);
  if (name === undefined) return;
  const root = target.kind === "node" ? locateNode(project, target.id)?.scene.root : undefined;
  askText({
    title: `Rename ${name}`,
    placeholder: "New name",
    icon: RiEditLine,
    problem: (to) =>
      target.kind === "node"
        ? nodeNameProblem(root ?? null, target.id, to)
        : nameProblem(to, namesBeside(project, target), symbolWords[target.kind]),
    done: (to) => store.renameSymbol(target, to),
  });
}

export interface ReferenceLine {
  /** The block to go to. */
  id: string;
  line: number;
  text: string;
  /** Where the name is in the text. */
  spans: { start: number; end: number }[];
  declares: boolean;
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** One script's uses as lines of its code, in order. */
export function referenceLines(
  references: readonly Reference[],
  analysis: Pick<Analysis, "text" | "aliases" | "statementOf"> | undefined,
  name: string,
  shown = analysis?.text,
): ReferenceLine[] {
  if (!analysis || !shown) return [];
  const code = shown.code.split("\n");
  const forms = [...new Set([name, codeName(name), identifierOf(name)])].map(escape).join("|");
  const pattern = new RegExp(`(?<![\\w$])(?:${forms})(?![\\w$])`, "g");
  const found = new Map<number, ReferenceLine>();
  for (const { id, declares } of references) {
    const stmt = analysis.statementOf.get(id) ?? id;
    const line = shown.lines.get(id) ?? shown.lines.get(stmt);
    if (!line) continue;
    const at = found.get(line);
    if (at) {
      at.declares ||= declares;
      continue;
    }
    const text = code[line - 1] ?? "";
    const spans = [...text.matchAll(pattern)].map((m) => ({
      start: m.index,
      end: m.index + m[0].length,
    }));
    found.set(line, { id: analysis.aliases.get(id) ?? id, line, text, spans, declares });
  }
  return [...found.values()].sort((a, b) => a.line - b.line);
}

provideBlocksHost({
  hasSymbol: (scriptId, blockId) => !!symbolOf(scriptId, blockId),
  findReferences: (scriptId, blockId) => findAllReferences(symbolOf(scriptId, blockId)),
  renameSymbol: (scriptId, blockId) => renameSymbol(symbolOf(scriptId, blockId)),
});
