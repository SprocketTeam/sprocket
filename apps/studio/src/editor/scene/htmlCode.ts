import { StateEffect, StateField, type Range } from "@codemirror/state";
import { Decoration, EditorView, lineNumbers, placeholder } from "@codemirror/view";
import { diffLines } from "../../project/changes.ts";
import type { HtmlLine } from "../../project/html.ts";
import { createPlainView } from "./codeView.ts";

interface Span {
  from: number;
  to: number;
  kind?: string;
  nodeId?: string;
}

interface HtmlCode {
  text: string;
  lines: Span[];
  tokens: Span[];
}

const KIND: Record<string, string | undefined> = {
  tag: "control",
  attr: "variable",
  value: "literal",
  comment: "comment",
};

/** The page's lines as one text, and the node each part of it is from. */
export function htmlCode(lines: readonly HtmlLine[]): HtmlCode {
  let text = "";
  const code: Omit<HtmlCode, "text"> = { lines: [], tokens: [] };
  lines.forEach((line, i) => {
    if (i) text += "\n";
    const from = text.length;
    text += "  ".repeat(line.depth);
    for (const token of line.tokens) {
      const start = text.length;
      // CodeMirror counts any line break as one character.
      text += token.text.replace(/\r\n?/g, "\n");
      const kind = token.kind && KIND[token.kind];
      if (text.length > start && (kind || token.nodeId))
        code.tokens.push({ from: start, to: text.length, kind, nodeId: token.nodeId });
    }
    code.lines.push({ from, to: text.length, nodeId: line.nodeId });
  });
  return { text, ...code };
}

const MOST_COMPARED = 250_000;

/** Which lines changed, one edit for each run, so what's on screen keeps its place. */
function lineEdits(before: string, after: string) {
  const a = before.split("\n");
  const b = after.split("\n");
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let end = 0;
  const most = Math.min(a.length, b.length) - start;
  while (end < most && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  const old = a.slice(start, a.length - end);
  const next = b.slice(start, b.length - end);

  const edits: { from: number; to: number; insert: string }[] = [];
  let at = a.slice(0, start).reduce((n, line) => n + line.length + 1, 0);
  let removed = 0;
  let added: string[] = [];
  const close = () => {
    if (!removed && !added.length) return;
    const to = at + removed;
    // With the line break before it where there is one: the last line has none after it.
    if (at) edits.push({ from: at - 1, to: to - 1, insert: added.map((l) => `\n${l}`).join("") });
    else if (to <= before.length)
      edits.push({ from: 0, to, insert: added.map((l) => `${l}\n`).join("") });
    else edits.push({ from: 0, to: before.length, insert: added.join("\n") });
    at = to;
    removed = 0;
    added = [];
  };
  const same = (line: string) => {
    close();
    at += line.length + 1;
  };
  if (old.length === next.length)
    old.forEach((line, i) => {
      if (line === next[i]) return same(line);
      removed += line.length + 1;
      added.push(next[i]!);
    });
  else if (old.length * next.length <= MOST_COMPARED) {
    // Marked, because an empty text has no lines there.
    const marked = (lines: string[]) => lines.map((line) => `|${line}`).join("\n");
    for (const { kind, text } of diffLines(marked(old), marked(next))) {
      const line = text.slice(1);
      if (kind === "same") same(line);
      else if (kind === "removed") removed += line.length + 1;
      else added.push(line);
    }
  } else {
    removed = old.reduce((n, line) => n + line.length + 1, 0);
    added = next;
  }
  close();
  return edits;
}

interface Shown extends HtmlCode {
  selectedId: string;
}

const setShown = StateEffect.define<Shown>();

const shown = StateField.define<Shown>({
  create: () => ({ text: "", lines: [], tokens: [], selectedId: "" }),
  update: (value, tr) => tr.effects.reduce((v, e) => (e.is(setShown) ? e.value : v), value),
  provide: (field) =>
    EditorView.decorations.compute([field], (state) => {
      const { lines, tokens, selectedId } = state.field(field);
      const selected = (nodeId?: string) =>
        nodeId && nodeId === selectedId ? "cm-sp-selected" : "";
      const ranges: Range<Decoration>[] = [];
      for (const { from, to, nodeId } of lines) {
        if (!nodeId) continue;
        const line = Decoration.line({
          class: selected(nodeId),
          attributes: { "data-node-line": nodeId },
        });
        // Text with line breaks in it takes several lines.
        for (let at = from; at <= to; at = state.doc.lineAt(at).to + 1)
          ranges.push(line.range(state.doc.lineAt(at).from));
      }
      for (const { from, to, kind, nodeId } of tokens)
        ranges.push(
          Decoration.mark({
            class: `${kind ? `tok-${kind}` : ""} ${selected(nodeId)}`.trim(),
            ...(nodeId && { attributes: { "data-part": nodeId } }),
          }).range(from, to),
        );
      return Decoration.set(ranges, true);
    }),
});

const htmlTheme = EditorView.theme({
  // The view's floating controls are over the first lines.
  ".cm-content": { padding: "36px 0 8px" },
  ".cm-line": { cursor: "var(--cursor-interactive, pointer)" },
  ".cm-line:hover": { backgroundColor: "color-mix(in oklab, var(--fg) 5%, transparent)" },
  // Clear enough to show selected text, which is drawn under it.
  ".cm-line.cm-sp-selected, .cm-line .cm-sp-selected": {
    backgroundColor: "color-mix(in oklab, var(--fg) 10%, transparent)",
  },
  ".cm-lineNumbers .cm-gutterElement": { minWidth: "2.5rem", paddingRight: "0.75rem" },
  ".cm-placeholder": { fontFamily: "var(--font-sans)", color: "var(--muted-fg)" },
  ".cm-panels-top": { top: "36px" },
});

export const createHtmlView = (parent: HTMLElement, select: (nodeId: string) => void) =>
  createPlainView(parent, "HTML view (read-only)", [
    shown,
    lineNumbers({
      formatNumber: (n, state) => (state.doc.length ? String(n) : ""),
      domEventHandlers: {
        click(view, { from }) {
          const line = view.state.field(shown).lines.findLast((l) => l.from <= from);
          if (line?.nodeId) select(line.nodeId);
          return !!line?.nodeId;
        },
      },
    }),
    placeholder("Nothing on the page yet."),
    EditorView.domEventHandlers({
      click(event, view) {
        if (!(event.target instanceof Element) || !view.state.selection.main.empty) return false;
        const id =
          event.target.closest("[data-part]")?.getAttribute("data-part") ??
          event.target.closest("[data-node-line]")?.getAttribute("data-node-line");
        if (id) select(id);
        return false;
      },
    }),
    htmlTheme,
  ]);

/** Shows the page as it is now. What didn't change keeps its place, so the scroll does too. */
export function showHtml(view: EditorView, lines: readonly HtmlLine[], selectedId: string) {
  const code = htmlCode(lines);
  view.dispatch({
    changes: lineEdits(view.state.doc.toString(), code.text),
    effects: setShown.of({ ...code, selectedId }),
  });
}
