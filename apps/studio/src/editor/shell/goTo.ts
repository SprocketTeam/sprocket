import type { Program } from "@sprocket/lang";
import {
  RiBox3Line,
  RiDatabase2Line,
  RiEqualizer2Line,
  RiFlashlightLine,
  RiFunctionLine,
  RiListOrdered,
  RiTableLine,
  type RemixiconComponentType,
} from "@remixicon/react";
import { functionLabel } from "../../blocks/completion.ts";
import { eventLabel } from "../../blocks/eventLabel.ts";
import { allScripts, findScript, type NodeScript } from "../../project/model.ts";
import { store } from "../../project/store.ts";
import { BLOCKS, revealBlockLine, revealLine, TYPESCRIPT } from "../panels/scriptView.ts";
import { activeScriptTab, openScript, scriptViewOf } from "./dock/dock.ts";
import { showQuickPick } from "./quickPick.ts";

export type SymbolKind = "Event" | "Function" | "Variable" | "Class" | "Storage" | "Record Type";

export interface ScriptSymbol {
  id: string;
  name: string;
  kind: SymbolKind;
  /** The class it's in. */
  inside?: string;
}

const ICONS: Record<SymbolKind, RemixiconComponentType> = {
  Event: RiFlashlightLine,
  Function: RiFunctionLine,
  Variable: RiEqualizer2Line,
  Class: RiBox3Line,
  Storage: RiDatabase2Line,
  "Record Type": RiTableLine,
};

const MAX_SHOWN = 200;

export function symbolsOf(program: Program): ScriptSymbol[] {
  return [
    ...program.scripts.map((s) => ({
      id: s.id,
      name: eventLabel(s.event, store.state.project.type === "app"),
      kind: "Event" as const,
    })),
    ...program.functions.map((f) => ({
      id: f.id,
      name: functionLabel(f),
      kind: "Function" as const,
    })),
    ...program.globals.map((g) => ({ id: g.id, name: g.name, kind: "Variable" as const })),
    ...(program.classes ?? []).flatMap((c) => [
      { id: c.id, name: c.name, kind: "Class" as const },
      ...c.members.map((m) => ({
        id: m.id,
        name:
          m.kind === "constructor" ? "constructor" : m.kind === "field" ? m.name : functionLabel(m),
        kind: m.kind === "field" ? ("Variable" as const) : ("Function" as const),
        inside: c.name,
      })),
    ]),
    ...(program.stores ?? []).map((s) => ({ id: s.id, name: s.name, kind: "Storage" as const })),
    ...program.records.map((r) => ({ id: r.id, name: r.name, kind: "Record Type" as const })),
  ];
}

const holds = (value: unknown, matches: (id: unknown) => boolean): boolean => {
  if (!value || typeof value !== "object") return false;
  if (Array.isArray(value)) return value.some((v) => holds(v, matches));
  if ("id" in value && matches(value.id)) return true;
  return Object.values(value).some((v) => holds(v, matches));
};

/** What a block is in: its event or function, after its class if it has one. */
export function symbolTrail(
  program: Program,
  blockId: string,
  aliases?: ReadonlyMap<string, string>,
): ScriptSymbol[] {
  const matches = (id: unknown) =>
    id === blockId || (typeof id === "string" && aliases?.get(id) === blockId);
  const within = (list: { id: string }[]) => list.find((d) => holds(d, matches))?.id;
  const top = within([...program.scripts, ...program.functions, ...(program.classes ?? [])]);
  const members = program.classes?.find((c) => c.id === top)?.members;
  const ids = [top, members && within(members)];
  const symbols = symbolsOf(program);
  return ids.flatMap((id) => symbols.filter((s) => s.id === id));
}

const DIALOGS: Partial<Record<SymbolKind, "variable" | "storage" | "record">> = {
  Variable: "variable",
  Storage: "storage",
  "Record Type": "record",
};

export function showSymbol(script: NodeScript, symbol: ScriptSymbol) {
  const view = scriptViewOf(script.id);
  openScript(script.id, { view });
  if (view !== BLOCKS) return revealBlockLine(script.id, symbol.id);
  // Script variables, storage, and record types live in dialogs, not on the canvas.
  const kind = symbol.inside ? undefined : DIALOGS[symbol.kind];
  if (kind) store.openDialog({ kind, scriptId: script.id, name: symbol.name });
  else store.reveal(script.id, symbol.id);
}

/** Every script's symbols, the open script's first. */
export function goToSymbol() {
  const open = activeScriptTab()?.scriptId;
  const scripts = allScripts(store.state.project).toSorted(
    (a, b) => Number(b.script.id === open) - Number(a.script.id === open),
  );
  const items = scripts.flatMap(({ node, script }) =>
    symbolsOf(script.program).map((symbol) => ({
      id: `${script.id}:${symbol.id}`,
      label: symbol.name,
      detail: symbol.inside ? `${symbol.kind} in ${symbol.inside}` : symbol.kind,
      icon: ICONS[symbol.kind],
      group: script.name === node.name ? `${script.name}.ts` : `${script.name}.ts on ${node.name}`,
      run: () => showSymbol(script, symbol),
    })),
  );
  showQuickPick({
    title: "Go to Symbol",
    placeholder: items.length ? "Select a function, event, or variable" : "No symbols",
    items: (query) => {
      const words = query.trim().toLowerCase().split(/\s+/);
      return items
        .filter((item) => {
          const text = `${item.label} ${item.detail} ${item.group}`.toLowerCase();
          return words.every((word) => text.includes(word));
        })
        .slice(0, MAX_SHOWN);
    },
  });
}

export function codeLines(scriptId: string): number {
  const script = findScript(store.state.project, scriptId)?.script;
  const code = script?.draft?.text ?? store.state.analyses[scriptId]?.text.code ?? "";
  return code.replace(/\n$/, "").split("\n").length;
}

/** The line someone typed, kept inside the script; undefined when it isn't a line number. */
export function lineFrom(text: string, last: number): number | undefined {
  if (!/^\d+$/.test(text.trim())) return undefined;
  return Math.min(Math.max(Number(text), 1), last);
}

/** Lines are numbered in Code only. */
export const canGoToLine = () => activeScriptTab()?.view === TYPESCRIPT;

export function goToLine() {
  const tab = activeScriptTab();
  if (tab?.view !== TYPESCRIPT) return;
  const { scriptId } = tab;
  const last = codeLines(scriptId);
  showQuickPick({
    title: "Go to Line",
    placeholder: `Line number, 1 to ${last}`,
    items: (query) => {
      const line = lineFrom(query, last);
      if (line === undefined) return [];
      return [
        {
          id: "line",
          label: `Go to line ${line}`,
          icon: RiListOrdered,
          run: () => {
            openScript(scriptId, { view: TYPESCRIPT });
            revealLine({ scriptId, line, start: 0, end: 0 });
          },
        },
      ];
    },
  });
}
