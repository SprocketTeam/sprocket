import {
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  completionKeymap,
  startCompletion,
  type CompletionContext,
  type CompletionSource,
} from "@codemirror/autocomplete";
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
  toggleBlockComment,
} from "@codemirror/commands";
import {
  bracketMatching,
  codeFolding,
  foldGutter,
  foldKeymap,
  foldService,
  indentOnInput,
  indentService,
  indentUnit,
} from "@codemirror/language";
import {
  Annotation,
  EditorSelection,
  EditorState,
  Prec,
  StateEffect,
  StateField,
  Transaction,
  RangeSet,
  RangeSetBuilder,
  type Extension,
  type Range,
  type SelectionRange,
} from "@codemirror/state";
import {
  crosshairCursor,
  Decoration,
  drawSelection,
  EditorView,
  gutter,
  gutterLineClass,
  GutterMarker,
  highlightActiveLine,
  highlightActiveLineGutter,
  hoverTooltip,
  keymap,
  layer,
  RectangleMarker,
  rectangularSelection,
  scrollPastEnd,
  ViewPlugin,
  WidgetType,
  type Command,
  type DecorationSet,
  type LayerMarker,
  type ViewUpdate,
} from "@codemirror/view";
import { linesToUncomment, slashesOf } from "./uncomment.ts";
import {
  closeSearchPanel,
  findNext,
  findPrevious,
  highlightSelectionMatches,
  openSearchPanel,
  replaceAll,
  replaceNext,
  search,
  SearchQuery,
  selectNextOccurrence,
  selectSelectionMatches,
  setSearchQuery,
} from "@codemirror/search";
import { showMinimap } from "@replit/codemirror-minimap";
import { closeFind, findIsOpen, openFind, setFind, textViewChanged } from "../canvas/find.ts";
import {
  askForSuggestions,
  iconOption,
  intellisense,
  noSuggestions,
  symbolSource,
  type CodeSymbols,
} from "./intellisense.ts";
import { registerSuggest } from "./suggest.ts";
import type { DiffLine } from "../../project/changes.ts";

export interface Token {
  from: number;
  to: number;
  kind: string;
}

export interface Squiggle {
  from: number;
  to: number;
  message?: string;
  warning?: boolean;
}

/** Lines that differ from the last commit; a deletion sits on the line above it (`above` at the top). */
export interface LineChange {
  from: number;
  to: number;
  kind: "added" | "modified" | "deleted";
  removed: string[];
  above?: boolean;
}

export interface CodeMarks {
  changes?: LineChange[];
  paused?: number;
  /** What the variables on a line are, shown after it while paused. */
  values?: Map<number, string>;
  /** Lines with a problem that has no exact place, and its message. */
  errors: Map<number, string>;
  breakpoints: Set<number>;
  /** Lines with a statement, so a breakpoint can go there. */
  statements: Set<number>;
  /** Text that doesn't read back into blocks, or that the checker found a problem in. */
  squiggles: Squiggle[];
}

export interface CodeHandlers {
  clickLine: (line: number) => void;
  clickGutter: (line: number) => void;
  /** The text after someone typed in it. */
  edit?: (text: string) => void;
  blur?: () => void;
  /** What the script declares and can use, for completion, hover and Go to Definition. */
  symbols?: () => CodeSymbols | undefined;
  /** Draws a change's peek into `dom`; returns how to take it down. */
  renderPeek?: (dom: HTMLElement, peek: ChangePeek) => () => void;
  /** A right-click on the minimap, at the screen point. */
  minimapMenu?: (x: number, y: number) => void;
}

export interface ChangePeek {
  change: LineChange;
  index: number;
  total: number;
  editable: boolean;
  step: (direction: 1 | -1) => void;
  revert: () => void;
  close: () => void;
}

/** What the language gives the editor: words to complete and how comments start. */
export interface CodeLanguage {
  grammar: string;
  words: Record<string, string>;
  calls: Record<string, string>;
}

// Marks a change the view made itself (new code from blocks), not typing.
const external = Annotation.define<boolean>();

const EMPTY: CodeMarks = {
  errors: new Map(),
  breakpoints: new Set(),
  statements: new Set(),
  squiggles: [],
};

export const setMarks = StateEffect.define<CodeMarks>();

const marks = StateField.define<CodeMarks>({
  create: () => EMPTY,
  update: (value, tr) => tr.effects.reduce((v, e) => (e.is(setMarks) ? e.value : v), value),
});

const lineClass = (name: string) => Decoration.line({ class: name });
const PAUSED = lineClass("cm-sp-paused");
const ERROR = lineClass("cm-sp-error");
const PROBLEM = Decoration.mark({ class: "cm-sp-problem" });
const WARNING = Decoration.mark({ class: "cm-sp-warning" });

class ValuesWidget extends WidgetType {
  constructor(readonly text: string) {
    super();
  }
  override eq(other: ValuesWidget) {
    return other.text === this.text;
  }
  toDOM() {
    const el = document.createElement("span");
    el.className = "cm-sp-values";
    el.textContent = this.text;
    return el;
  }
}

function markDecorations(m: CodeMarks, doc: EditorState["doc"]) {
  const ranges: Range<Decoration>[] = [];
  const line = (n: number | undefined, deco: Decoration) => {
    if (n && n <= doc.lines) ranges.push(deco.range(doc.line(n).from));
  };
  for (const n of m.errors.keys()) line(n, ERROR);
  line(m.paused, PAUSED);
  for (const [n, text] of m.values ?? []) {
    if (n > doc.lines) continue;
    const widget = Decoration.widget({ widget: new ValuesWidget(text), side: 1 });
    ranges.push(widget.range(doc.line(n).to));
  }
  for (const squiggle of m.squiggles) {
    const from = Math.min(squiggle.from, doc.length);
    const to = Math.min(Math.max(squiggle.to, from + 1), doc.length);
    if (from < to) ranges.push((squiggle.warning ? WARNING : PROBLEM).range(from, to));
    else if (!squiggle.warning) line(doc.lineAt(from).number, ERROR);
  }
  return Decoration.set(ranges, true);
}

// Built when the marks come in, then moved along with typing until the next ones.
const decorations = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(deco, tr) {
    for (const e of tr.effects) if (e.is(setMarks)) return markDecorations(e.value, tr.state.doc);
    return tr.docChanged ? deco.map(tr.changes) : deco;
  },
  provide: (f) => EditorView.decorations.from(f),
});

const tokenDecos = new Map<string, Decoration>();
function tokenDeco(kind: string) {
  let deco = tokenDecos.get(kind);
  if (!deco) tokenDecos.set(kind, (deco = Decoration.mark({ class: `tok-${kind}` })));
  return deco;
}

function firstTokenAfter(tokens: Token[], pos: number) {
  let lo = 0;
  let hi = tokens.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (tokens[mid]!.to <= pos) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

// Colors follow the text as it's typed, and only the lines on screen get marks.
function highlighting(tokenize: (code: string) => Token[]) {
  return ViewPlugin.fromClass(
    class {
      tokens: Token[];
      decorations: DecorationSet;
      constructor(view: EditorView) {
        this.tokens = tokenize(view.state.doc.toString());
        this.decorations = this.build(view);
      }
      update(update: ViewUpdate) {
        if (update.docChanged) this.tokens = tokenize(update.state.doc.toString());
        if (update.docChanged || update.viewportChanged) this.decorations = this.build(update.view);
      }
      build(view: EditorView) {
        const builder = new RangeSetBuilder<Decoration>();
        const { tokens } = this;
        let next = 0;
        for (const { from, to } of view.visibleRanges)
          for (
            let i = Math.max(next, firstTokenAfter(tokens, from));
            i < tokens.length && tokens[i]!.from < to;
            i++, next = i
          )
            builder.add(tokens[i]!.from, tokens[i]!.to, tokenDeco(tokens[i]!.kind));
        return builder.finish();
      }
    },
    { decorations: (v) => v.decorations },
  );
}

class LineMarker extends GutterMarker {
  constructor(
    readonly n: number,
    readonly statement: boolean,
    readonly breakpoint: boolean,
  ) {
    super();
  }
  eq(other: LineMarker) {
    return (
      other.n === this.n &&
      other.statement === this.statement &&
      other.breakpoint === this.breakpoint
    );
  }
  toDOM() {
    const el = document.createElement("span");
    el.className = "cm-sp-line";
    if (this.statement) {
      el.setAttribute(
        "aria-label",
        this.breakpoint
          ? `Remove breakpoint on line ${this.n}`
          : `Add breakpoint on line ${this.n}`,
      );
      const dot = document.createElement("span");
      dot.className = this.breakpoint ? "cm-sp-dot cm-sp-dot-on" : "cm-sp-dot";
      el.append(dot);
    }
    el.append(String(this.n));
    return el;
  }
}

const marksChanged = (update: {
  docChanged: boolean;
  transactions: readonly { effects: readonly StateEffect<unknown>[] }[];
}) => update.docChanged || update.transactions.some((t) => t.effects.some((e) => e.is(setMarks)));

function lineGutter(handlers: () => CodeHandlers) {
  return gutter({
    class: "cm-sp-gutter",
    lineMarker(view, block) {
      const n = view.state.doc.lineAt(block.from).number;
      const m = view.state.field(marks);
      return new LineMarker(n, m.statements.has(n), m.breakpoints.has(n));
    },
    lineMarkerChange: marksChanged,
    initialSpacer: () => new LineMarker(999, false, false),
    domEventHandlers: {
      mousedown(view, block) {
        handlers().clickGutter(view.state.doc.lineAt(block.from).number);
        return true;
      },
    },
  });
}

class ChangeMarker extends GutterMarker {
  constructor(
    readonly kind: LineChange["kind"],
    readonly above: boolean,
  ) {
    super();
  }
  eq(other: ChangeMarker) {
    return other.kind === this.kind && other.above === this.above;
  }
  toDOM() {
    const el = document.createElement("span");
    el.className = `cm-sp-change cm-sp-change-${this.kind}${this.above ? " cm-sp-change-above" : ""}`;
    el.setAttribute(
      "aria-label",
      this.kind === "added"
        ? "Added lines"
        : this.kind === "deleted"
          ? "Deleted lines"
          : "Changed lines",
    );
    return el;
  }
}

const changesOf = (state: EditorState) => state.field(marks).changes ?? [];
const changeAt = (changes: LineChange[], n: number) =>
  changes.findIndex((c) => n >= c.from && n <= c.to);

const setPeek = StateEffect.define<number | null>();

// The open peek, by the first line of its change; it closes when that change goes away.
const peekAt = StateField.define<number | null>({
  create: () => null,
  update(value, tr) {
    for (const e of tr.effects) {
      if (e.is(setPeek)) value = e.value;
      else if (
        e.is(setMarks) &&
        value !== null &&
        !(e.value.changes ?? []).some((c) => c.from === value)
      )
        value = null;
    }
    return value;
  },
});

function openPeek(view: EditorView, index: number) {
  const change = changesOf(view.state)[index];
  if (!change) return;
  const line = view.state.doc.line(Math.min(change.from, view.state.doc.lines));
  view.dispatch({
    effects: [setPeek.of(change.from), EditorView.scrollIntoView(line.from, { y: "center" })],
    selection: EditorSelection.cursor(line.from),
  });
}

const stepChange =
  (direction: 1 | -1): Command =>
  (view) => {
    const changes = changesOf(view.state);
    if (!changes.length) return false;
    const n = view.state.doc.lineAt(view.state.selection.main.head).number;
    const ahead =
      direction > 0 ? changes.findIndex((c) => c.from > n) : changes.findLastIndex((c) => c.to < n);
    openPeek(view, ahead >= 0 ? ahead : direction > 0 ? 0 : changes.length - 1);
    return true;
  };

function revertChange(view: EditorView, change: LineChange) {
  const { doc } = view.state;
  const old = change.removed.join("\n");
  const last = doc.line(Math.min(change.to, doc.lines));
  let edit: { from: number; to?: number; insert: string };
  if (change.kind === "deleted")
    edit = change.above ? { from: 0, insert: `${old}\n` } : { from: last.to, insert: `\n${old}` };
  else if (change.kind === "modified")
    edit = { from: doc.line(change.from).from, to: last.to, insert: old };
  else if (change.from > 1) edit = { from: doc.line(change.from - 1).to, to: last.to, insert: "" };
  else edit = { from: 0, to: Math.min(last.to + 1, doc.length), insert: "" };
  view.dispatch({ changes: edit, effects: setPeek.of(null), userEvent: "input.revert" });
  view.focus();
}

const changeGutter = gutter({
  class: "cm-sp-changes",
  lineMarker(view, block) {
    const changes = changesOf(view.state);
    const index = changeAt(changes, view.state.doc.lineAt(block.from).number);
    const change = changes[index];
    return change ? new ChangeMarker(change.kind, !!change.above) : null;
  },
  lineMarkerChange: marksChanged,
  domEventHandlers: {
    mousedown(view, block) {
      const changes = changesOf(view.state);
      const index = changeAt(changes, view.state.doc.lineAt(block.from).number);
      if (index < 0) return false;
      const open = view.state.field(peekAt) === changes[index]!.from;
      if (open) view.dispatch({ effects: setPeek.of(null) });
      else openPeek(view, index);
      return true;
    },
  },
});

const peekCleanup = new WeakMap<HTMLElement, () => void>();

class PeekWidget extends WidgetType {
  constructor(
    readonly peek: Omit<ChangePeek, "step" | "revert" | "close">,
    readonly render: NonNullable<CodeHandlers["renderPeek"]>,
  ) {
    super();
  }
  eq(other: PeekWidget) {
    return (
      other.peek.index === this.peek.index &&
      other.peek.total === this.peek.total &&
      other.peek.editable === this.peek.editable &&
      JSON.stringify(other.peek.change) === JSON.stringify(this.peek.change)
    );
  }
  toDOM(view: EditorView) {
    const dom = document.createElement("div");
    dom.className = "cm-sp-peek";
    const close = () => {
      view.dispatch({ effects: setPeek.of(null) });
      view.focus();
    };
    peekCleanup.set(
      dom,
      this.render(dom, {
        ...this.peek,
        step: (direction) => {
          const total = changesOf(view.state).length;
          openPeek(view, (this.peek.index + direction + total) % total);
        },
        revert: () => revertChange(view, this.peek.change),
        close,
      }),
    );
    return dom;
  }
  destroy(dom: HTMLElement) {
    peekCleanup.get(dom)?.();
  }
  ignoreEvent() {
    return true;
  }
}

const PEEKED = lineClass("cm-sp-peeked");

function changePeek(handlers: () => CodeHandlers, editable: boolean): Extension {
  return [
    peekAt,
    changeGutter,
    keymap.of([
      { key: "Alt-F5", run: stepChange(1), shift: stepChange(-1), preventDefault: true },
      {
        key: "Escape",
        run: (view) => {
          if (view.state.field(peekAt) === null) return false;
          view.dispatch({ effects: setPeek.of(null) });
          return true;
        },
      },
    ]),
    EditorView.decorations.compute([peekAt, marks, "doc"], (state) => {
      const at = state.field(peekAt);
      const render = handlers().renderPeek;
      const changes = changesOf(state);
      const index = changes.findIndex((c) => c.from === at);
      const change = changes[index];
      const { doc } = state;
      if (!render || !change || change.to > doc.lines) return Decoration.none;
      const ranges: Range<Decoration>[] = [];
      if (change.kind !== "deleted")
        for (let n = change.from; n <= change.to; n++) ranges.push(PEEKED.range(doc.line(n).from));
      const widget = new PeekWidget({ change, index, total: changes.length, editable }, render);
      ranges.push(
        change.above
          ? Decoration.widget({ widget, block: true, side: -1 }).range(0)
          : Decoration.widget({ widget, block: true, side: 1 }).range(doc.line(change.to).to),
      );
      return Decoration.set(ranges, true);
    }),
  ];
}

const SVG = "http://www.w3.org/2000/svg";

// Remix Icon's arrow-down-s-line, turned to point right when folded.
function chevron(open: boolean) {
  const el = document.createElement("span");
  el.className = open ? "cm-sp-fold" : "cm-sp-fold cm-sp-folded";
  el.setAttribute("aria-label", open ? "Fold" : "Unfold");
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  const path = document.createElementNS(SVG, "path");
  path.setAttribute(
    "d",
    "M12 13.1717L16.9497 8.22192L18.364 9.63614L12 16.0001L5.63605 9.63614L7.05026 8.22192L12 13.1717Z",
  );
  svg.append(path);
  el.append(svg);
  return el;
}

const indentOf = (text: string) => /^ */.exec(text)![0].length;
const blank = (text: string) => !text.trim();

// A line folds the lines under it that are indented further, so a closing brace stays in view.
const indentFold = foldService.of((state, lineStart, lineEnd) => {
  const line = state.doc.lineAt(lineStart);
  if (blank(line.text)) return null;
  const indent = indentOf(line.text);
  let last = line.number;
  for (let n = line.number + 1; n <= state.doc.lines; n++) {
    const next = state.doc.line(n).text;
    if (blank(next)) continue;
    if (indentOf(next) <= indent) break;
    last = n;
  }
  return last > line.number ? { from: lineEnd, to: state.doc.line(last).to } : null;
});

const folding: Extension = [
  indentFold,
  codeFolding({
    placeholderDOM(_view, onclick) {
      const el = document.createElement("span");
      el.className = "cm-foldPlaceholder";
      el.setAttribute("aria-label", "Unfold");
      el.textContent = "…";
      el.onclick = onclick;
      return el;
    },
  }),
  foldGutter({ markerDOM: chevron }),
];

// Where layer markers are measured from: the scroller's corner, scrolled with the content.
function layerBase(view: EditorView) {
  const rect = view.scrollDOM.getBoundingClientRect();
  return {
    left: rect.left - view.scrollDOM.scrollLeft * view.scaleX,
    top: rect.top - view.scrollDOM.scrollTop * view.scaleY,
  };
}

function rowsOf(
  view: EditorView,
  range: SelectionRange,
  cls: string,
  base: ReturnType<typeof layerBase>,
) {
  const markers: LayerMarker[] = [];
  const sliver = view.defaultCharacterWidth * 0.6;
  for (const block of view.viewportLineBlocks) {
    if (block.to < range.from || block.from > range.to) continue;
    const start = Math.max(range.from, block.from);
    const end = Math.min(range.to, block.to);
    const continues = range.to > block.to;
    if (start === end && !continues) continue;
    const left = view.coordsAtPos(start, 1);
    const right = view.coordsAtPos(end, -1);
    if (!left || !right) continue;
    const width = Math.max(0, right.left - left.left) + (continues ? sliver : 0);
    const top = view.documentTop + block.top - base.top;
    markers.push(new RectangleMarker(cls, left.left - base.left, top, width, block.height));
  }
  return markers;
}

// Like Monaco: a selection covers the selected text on each line at the full line height, and a
// selected line break adds a sliver, so the rows join into one shape and empty lines still show.
const textSelection = layer({
  above: false,
  class: "cm-textSelectionLayer",
  update: (u) => u.docChanged || u.selectionSet || u.viewportChanged || u.geometryChanged,
  markers(view) {
    const base = layerBase(view);
    return view.state.selection.ranges.flatMap((range) =>
      range.empty ? [] : rowsOf(view, range, "cm-selectionBackground", base),
    );
  },
});

// A guide at each indent step; a blank line takes the smaller indent of the lines around it.
const indentGuides = layer({
  above: false,
  class: "cm-sp-guides",
  update: (u) => u.docChanged || u.viewportChanged || u.geometryChanged || u.selectionSet,
  markers(view) {
    const { doc } = view.state;
    const unit = 2;
    const base = layerBase(view);
    const width = view.defaultCharacterWidth;
    const near = (n: number, step: 1 | -1) => {
      for (
        let i = n + step, tries = 0;
        i >= 1 && i <= doc.lines && tries < 200;
        i += step, tries++
      ) {
        const text = doc.line(i).text;
        if (!blank(text)) return indentOf(text);
      }
      return 0;
    };
    const head = doc.lineAt(view.state.selection.main.head);
    const headIndent = blank(head.text)
      ? Math.min(near(head.number, -1), near(head.number, 1))
      : indentOf(head.text);
    // The guide of the block the caret is in: one step left of the caret line's own indent.
    const activeColumn = headIndent - unit;
    let activeFrom = head.number;
    let activeTo = head.number;
    const inActive = (n: number) => {
      const text = doc.line(n).text;
      return blank(text) || indentOf(text) > activeColumn;
    };
    if (activeColumn >= 0) {
      while (activeFrom > 1 && inActive(activeFrom - 1)) activeFrom--;
      while (activeTo < doc.lines && inActive(activeTo + 1)) activeTo++;
    }
    const markers: LayerMarker[] = [];
    for (const block of view.viewportLineBlocks) {
      const line = doc.lineAt(block.from);
      const indent = blank(line.text)
        ? Math.min(near(line.number, -1), near(line.number, 1))
        : indentOf(line.text);
      if (!indent) continue;
      const at = view.coordsAtPos(line.from, 1);
      if (!at) continue;
      const top = view.documentTop + block.top - base.top;
      for (let column = 0; column < indent; column += unit) {
        const active =
          column === activeColumn && line.number >= activeFrom && line.number <= activeTo;
        const cls = active ? "cm-sp-guide cm-sp-guide-active" : "cm-sp-guide";
        markers.push(
          new RectangleMarker(cls, at.left - base.left + column * width, top, 1, block.height),
        );
      }
    }
    return markers;
  },
});

const theme = EditorView.theme({
  "&": {
    height: "100%",
    backgroundColor: "var(--background)",
    color: "var(--fg)",
    fontSize: "12px",
  },
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": { fontFamily: "var(--font-mono)", lineHeight: "20px", overflow: "auto" },
  ".cm-content": { padding: "8px 0", caretColor: "var(--fg)" },
  ".cm-gutters": {
    backgroundColor: "var(--background)",
    color: "var(--muted-fg)",
    border: "none",
  },
  ".cm-gutterElement": { userSelect: "none" },
  ".cm-activeLineGutter": { backgroundColor: "transparent", color: "var(--fg)" },
  ".cm-sp-line": {
    position: "relative",
    display: "block",
    width: "2.5rem",
    paddingRight: "0.25rem",
    textAlign: "right",
  },
  ".cm-sp-dot": {
    position: "absolute",
    top: "50%",
    left: "0.25rem",
    width: "0.5rem",
    height: "0.5rem",
    transform: "translateY(-50%)",
    borderRadius: "9999px",
    backgroundColor: "var(--destructive)",
    opacity: "0",
  },
  ".cm-gutterElement:hover .cm-sp-dot": { opacity: "0.4" },
  ".cm-sp-dot.cm-sp-dot-on, .cm-gutterElement:hover .cm-sp-dot.cm-sp-dot-on": { opacity: "1" },
  ".cm-foldGutter .cm-gutterElement": { width: "1rem", paddingRight: "0.25rem" },
  ".cm-sp-fold": {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    height: "100%",
    color: "var(--muted-fg)",
    cursor: "var(--cursor-interactive, pointer)",
    opacity: "0",
    transition: "opacity 120ms",
  },
  ".cm-sp-fold svg": { width: "14px", height: "14px", fill: "currentColor" },
  ".cm-sp-folded svg": { transform: "rotate(-90deg)" },
  ".cm-gutters:hover .cm-sp-fold, .cm-sp-fold.cm-sp-folded": { opacity: "1" },
  ".cm-sp-fold:hover": { color: "var(--fg)" },
  ".cm-foldPlaceholder": {
    margin: "0 2px",
    padding: "0 4px",
    border: "none",
    borderRadius: "3px",
    backgroundColor: "var(--muted)",
    color: "var(--muted-fg)",
    cursor: "var(--cursor-interactive, pointer)",
  },
  ".cm-line": { padding: "0 0 0 2px" },
  ".cm-activeLine": { backgroundColor: "transparent", boxShadow: "inset 0 0 0 1px var(--border)" },
  ".cm-sp-paused, .cm-sp-paused:hover": {
    backgroundColor: "color-mix(in oklab, var(--warning) 20%, transparent)",
    boxShadow: "inset 2px 0 0 var(--warning)",
  },
  ".cm-sp-values": {
    marginLeft: "2em",
    color: "var(--muted-fg)",
    fontStyle: "italic",
    pointerEvents: "none",
  },
  ".cm-sp-warning": {
    textDecoration: "underline wavy var(--warning)",
    textUnderlineOffset: "3px",
  },
  ".cm-sp-error, .cm-sp-problem": {
    textDecoration: "underline wavy var(--destructive)",
    textUnderlineOffset: "4px",
  },
  ".cm-searchMatch": { backgroundColor: "color-mix(in oklab, var(--warning) 30%, transparent)" },
  ".cm-searchMatch-selected": {
    backgroundColor: "color-mix(in oklab, var(--warning) 60%, transparent)",
  },
  ".cm-selectionMatch": { backgroundColor: "color-mix(in oklab, var(--primary) 18%, transparent)" },
  "&.cm-focused .cm-matchingBracket": {
    backgroundColor: "color-mix(in oklab, var(--primary) 15%, transparent)",
    outline: "1px solid color-mix(in oklab, var(--primary) 45%, transparent)",
  },
  "&.cm-focused .cm-nonmatchingBracket": {
    backgroundColor: "transparent",
    outline: "1px solid var(--destructive)",
  },
  ".cm-content ::selection, .cm-content::selection": { backgroundColor: "transparent" },
  ".cm-selectionBackground": {
    backgroundColor: "color-mix(in oklab, var(--accent) 60%, transparent)",
  },
  "&.cm-focused .cm-selectionBackground": {
    backgroundColor: "color-mix(in oklab, var(--primary) 22%, transparent)",
  },
  ".cm-selectionLayer": { display: "none" },
  ".cm-cursor, .cm-dropCursor": { borderLeftColor: "var(--fg)", borderLeftWidth: "2px" },
  ".cm-sp-changes .cm-gutterElement": {
    width: "6px",
    cursor: "var(--cursor-interactive, pointer)",
  },
  ".cm-sp-change": { position: "relative", display: "block", height: "100%" },
  ".cm-sp-change-added, .cm-sp-change-modified": {
    marginLeft: "1px",
    width: "3px",
  },
  ".cm-sp-change-added": { backgroundColor: "var(--success)" },
  ".cm-sp-change-modified": { backgroundColor: "var(--info)" },
  ".cm-sp-change-deleted::after": {
    content: '""',
    position: "absolute",
    left: "0",
    bottom: "-4px",
    borderTop: "4px solid transparent",
    borderBottom: "4px solid transparent",
    borderLeft: "5px solid var(--destructive)",
    zIndex: "1",
  },
  ".cm-sp-change-deleted.cm-sp-change-above::after": { top: "-4px", bottom: "auto" },
  ".cm-sp-peeked": { backgroundColor: "color-mix(in oklab, var(--success) 12%, transparent)" },
  ".cm-sp-peek": { margin: "2px 0" },
  ".cm-sp-guide": { backgroundColor: "color-mix(in oklab, var(--border) 70%, transparent)" },
  ".cm-sp-guide-active": { backgroundColor: "var(--muted-fg)" },
  ".cm-tooltip": {
    border: "1px solid var(--border)",
    borderRadius: "6px",
    backgroundColor: "var(--popover)",
    color: "var(--popover-fg)",
    boxShadow: "0 4px 12px rgb(0 0 0 / 0.12)",
    overflow: "hidden",
  },
  ".cm-sp-hover": {
    maxWidth: "28rem",
    padding: "4px 8px",
    fontFamily: "var(--font-sans)",
    fontSize: "12px",
  },
  ".cm-sp-hover code": { fontFamily: "var(--font-mono)" },
  ".cm-tooltip.cm-tooltip-autocomplete > ul": {
    fontFamily: "var(--font-mono)",
    fontSize: "12px",
    maxHeight: "16rem",
    padding: "4px",
  },
  ".cm-tooltip.cm-tooltip-autocomplete > ul > li": {
    padding: "2px 6px",
    borderRadius: "4px",
    lineHeight: "18px",
  },
  ".cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]": {
    backgroundColor: "var(--accent)",
    color: "var(--accent-fg)",
  },
  ".cm-completionMatchedText": {
    textDecoration: "none",
    fontWeight: "600",
    color: "var(--primary)",
  },
  ".cm-completionDetail": {
    marginLeft: "1em",
    color: "var(--muted-fg)",
    fontStyle: "normal",
  },
  ".cm-completionIcon": { display: "none" },
  ".cm-sp-icon": {
    display: "inline-flex",
    verticalAlign: "-3px",
    marginRight: "6px",
  },
  ".cm-sp-asset": {
    display: "inline-flex",
    alignItems: "center",
    gap: "3px",
    marginLeft: "4px",
    padding: "0 4px",
    borderRadius: "3px",
    backgroundColor: "var(--muted)",
    color: "var(--muted-fg)",
    fontFamily: "var(--font-sans)",
    fontSize: "0.85em",
    lineHeight: "1.4",
    userSelect: "none",
  },
  ".cm-sp-asset-icon": {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    width: "14px",
    height: "14px",
  },
  ".cm-sp-asset-icon img": { maxWidth: "100%", maxHeight: "100%", objectFit: "contain" },
  ".cm-sp-asset-preview img": {
    maxWidth: "96px",
    maxHeight: "96px",
    objectFit: "contain",
  },
  // The side panel sits outside the list, so the list's tooltip can't clip it.
  ".cm-tooltip.cm-tooltip-autocomplete": { overflow: "visible" },
  ".cm-tooltip.cm-completionInfo": {
    padding: "0",
    maxWidth: "22rem",
  },
  ".cm-sp-info": {
    display: "flex",
    flexDirection: "column",
    gap: "4px",
    maxWidth: "26rem",
    padding: "6px 8px",
    fontFamily: "var(--font-sans)",
    fontSize: "12px",
    lineHeight: "1.4",
  },
  ".cm-sp-info-head": {
    display: "flex",
    alignItems: "flex-start",
    fontFamily: "var(--font-mono)",
  },
  ".cm-sp-info-head .cm-sp-icon": { marginTop: "1px" },
  ".cm-sp-info-head code": { whiteSpace: "pre-wrap", wordBreak: "break-word" },
  ".cm-sp-sig-active": { fontWeight: "600", color: "var(--primary)" },
  ".cm-sp-info-doc code": {
    fontFamily: "var(--font-mono)",
    backgroundColor: "var(--muted)",
    borderRadius: "3px",
    padding: "0 3px",
  },
  ".cm-sp-info-origin": {
    color: "var(--muted-fg)",
    fontSize: "11px",
  },
});

const noPanels = EditorView.theme({
  // Laid out at no height, not display: none: a hidden panel's zero rect reads to drag
  // selection as the scroller's edge, so every drag scrolled down.
  ".cm-panels": { height: 0, overflow: "hidden", visibility: "hidden", border: "none" },
});

// Messages set their `code` parts as code, like the problem bar under the view.
function messageDOM(text: string) {
  const el = document.createElement("div");
  el.className = "cm-sp-hover";
  text.split("`").forEach((part, i) => {
    if (i % 2) {
      const code = document.createElement("code");
      code.textContent = part;
      el.append(code);
    } else el.append(part);
  });
  return el;
}

const problemHover = hoverTooltip((view, pos) => {
  const m = view.state.field(marks);
  const squiggle = m.squiggles.find(
    (s) => s.message && pos >= s.from && pos <= Math.max(s.to, s.from + 1),
  );
  if (squiggle)
    return {
      pos: squiggle.from,
      end: squiggle.to,
      above: true,
      create: () => ({ dom: messageDOM(squiggle.message!) }),
    };
  const line = view.state.doc.lineAt(pos);
  const message = m.errors.get(line.number);
  if (!message) return null;
  return {
    pos: line.from,
    end: line.to,
    above: true,
    create: () => ({ dom: messageDOM(message) }),
  };
});

// The studio's Find bar does the searching; CodeMirror's panel stays open only so its matches show.
const hiddenPanel = () => ({ dom: document.createElement("div") });

const findSelection = (view: EditorView) => {
  const { from, to } = view.state.selection.main;
  const picked = view.state.sliceDoc(from, to);
  if (picked && !picked.includes("\n")) setFind({ query: picked });
};

const findKeys = keymap.of([
  {
    key: "Mod-f",
    run: (view) => {
      findSelection(view);
      openFind();
      return true;
    },
    preventDefault: true,
  },
  { key: "Mod-g", run: findNext, shift: findPrevious, preventDefault: true },
  { key: "F3", run: findNext, shift: findPrevious, preventDefault: true },
  {
    key: "Mod-Alt-f",
    run: (view) => {
      findSelection(view);
      openFind(!view.state.readOnly);
      return true;
    },
    preventDefault: true,
  },
  {
    key: "Escape",
    run: () => {
      if (!findIsOpen()) return false;
      closeFind();
      return true;
    },
  },
]);

// Adding a caret above or below, and Mod-/, come with the default keymap.
const multiCursorKeys = keymap.of([
  { key: "Mod-d", run: selectNextOccurrence, preventDefault: true },
  { key: "Mod-Shift-l", run: selectSelectionMatches, preventDefault: true },
]);

// Turning one line of a commented event back on turns on what holds it too, or its braces don't match.
const uncommentWhole: Command = (view) => {
  const { state } = view;
  if (state.readOnly || state.selection.ranges.length > 1) return false;
  const { from, to } = state.selection.main;
  const at = (pos: number) => state.doc.lineAt(pos).number - 1;
  const lines = linesToUncomment(state.doc.toString().split("\n"), at(from), at(to));
  if (!lines) return false;
  view.dispatch({
    changes: lines.flatMap((i) => {
      const line = state.doc.line(i + 1);
      const slashes = slashesOf(line.text);
      if (!slashes) return [];
      const start = line.from + slashes.at;
      return [{ from: start, to: start + slashes.length }];
    }),
    userEvent: "delete.uncomment",
  });
  return true;
};

const commentKeys = keymap.of([
  { key: "Shift-Alt-a", run: toggleBlockComment, preventDefault: true },
]);

// A new line keeps the indent, one step more after an opening bracket; a closing one steps back.
const indent = indentService.of((context, pos) => {
  const line = context.lineAt(pos, -1);
  const before = context.state.doc.sliceString(line.from, pos);
  let column = indentOf(line.text);
  if (/[{([]\s*$/.test(before)) column += 2;
  const after = context.state.doc.sliceString(pos, context.state.doc.lineAt(pos).to);
  if (/^\s*[})\]]/.test(after)) column -= 2;
  return Math.max(0, column);
});

const HASH_COMMENTS = new Set(["py", "python", "rb", "ruby", "sh", "bash"]);

function languageData(language?: CodeLanguage) {
  const hash = !!language && HASH_COMMENTS.has(language.grammar);
  return EditorState.languageData.of(() => [
    {
      commentTokens: hash ? { line: "#" } : { line: "//", block: { open: "/*", close: "*/" } },
      closeBrackets: { brackets: ["(", "[", "{", "'", '"', "`"] },
      indentOnInput: /^\s*[})\]]$/,
    },
  ]);
}

// The language's own words and calls, then names already in the script.
function wordSource(language?: CodeLanguage): CompletionSource {
  const known = new Map<string, { type: string; detail?: string }>();
  for (const word of Object.keys(language?.words ?? {})) known.set(word, { type: "keyword" });
  for (const call of Object.keys(language?.calls ?? {}))
    if (!known.has(call)) known.set(call, { type: "function", detail: "()" });
  return (context: CompletionContext) => {
    const word = context.matchBefore(/[A-Za-z_$][\w$]*/);
    if (!word && !context.explicit) return null;
    const from = word?.from ?? context.pos;
    const options = [...known].map(([label, info]) => ({ label, ...info }));
    const seen = new Set(known.keys());
    const text = context.state.doc.toString();
    for (const match of text.matchAll(/[A-Za-z_$][\w$]{2,}/g)) {
      const name = match[0];
      if (seen.has(name) || match.index === from) continue;
      seen.add(name);
      options.push({ label: name, type: "variable" });
    }
    return { from, options, validFor: /^[\w$]*$/ };
  };
}

// Trigger Suggest is a studio command, so its keys show in Keyboard Shortcuts and can be rebound.
const completionKeys = completionKeymap.filter((binding) => binding.run !== startCompletion);

const suggestCommand = ViewPlugin.define((view) => ({
  destroy: registerSuggest(view.dom, () => askForSuggestions(view)),
}));

// What every code view has, typing or not: carets, selection, the current line, and the keys for them.
const caretAndSelection: Extension = [
  EditorState.tabSize.of(2),
  EditorState.allowMultipleSelections.of(true),
  drawSelection({ cursorBlinkRate: 1000 }),
  textSelection,
  highlightActiveLine(),
  highlightActiveLineGutter(),
  rectangularSelection({ eventFilter: (e) => e.altKey && e.shiftKey }),
  crosshairCursor({ key: "Alt" }),
  EditorView.clickAddsSelectionRange.of((e) => e.altKey),
  bracketMatching(),
  highlightSelectionMatches({ highlightWordAroundCursor: true, minSelectionLength: 2 }),
  multiCursorKeys,
];

// It adds a line under this one, and the studio runs the project with it.
const codeKeys = defaultKeymap.filter((binding) => binding.key !== "Mod-Enter");

const readOnly: Extension = [EditorState.readOnly.of(true), keymap.of(defaultKeymap)];

function editing(handlers: () => CodeHandlers, language?: CodeLanguage): Extension {
  const symbols = () => handlers().symbols?.();
  const known = symbolSource(symbols);
  const words = wordSource(language);
  return [
    history(),
    indentUnit.of("  "),
    indent,
    indentOnInput(),
    closeBrackets(),
    autocompletion({
      override: [(context) => (symbols() ? known(context) : words(context))],
      icons: false,
      addToOptions: [iconOption],
      activateOnTypingDelay: 80,
      defaultKeymap: false,
    }),
    Prec.highest(keymap.of(completionKeys)),
    suggestCommand,
    noSuggestions,
    ...(language && HASH_COMMENTS.has(language.grammar)
      ? []
      : [keymap.of([{ key: "Mod-/", run: uncommentWhole }])]),
    keymap.of([...closeBracketsKeymap, ...codeKeys, ...historyKeymap, indentWithTab]),
    commentKeys,
    EditorView.updateListener.of((update) => {
      if (update.docChanged && update.transactions.some((t) => !t.annotation(external)))
        handlers().edit?.(update.state.doc.toString());
      if (update.focusChanged && !update.view.hasFocus) handlers().blur?.();
    }),
  ];
}

const setMinimapOn = StateEffect.define<boolean>();

const minimapOn = StateField.define<boolean>({
  create: () => false,
  update: (value, tr) => tr.effects.reduce((v, e) => (e.is(setMinimapOn) ? e.value : v), value),
});

const minimap = (handlers: () => CodeHandlers) =>
  showMinimap.compute([minimapOn], (state) =>
    state.field(minimapOn)
      ? {
          create: () => ({ dom: document.createElement("div") }),
          eventHandlers: {
            contextmenu: (e) => {
              e.preventDefault();
              handlers().minimapMenu?.(e.clientX, e.clientY);
            },
          },
        }
      : null,
  );

export const showCodeMinimap = (view: EditorView, on: boolean) =>
  view.dispatch({ effects: setMinimapOn.of(on) });

/** A code view: Find, the breakpoint gutter, and typing when `editable`. Read-only, the rest is the same. */
export function createCodeView(
  parent: HTMLElement,
  doc: string,
  label: string,
  handlers: () => CodeHandlers,
  editable = false,
  language?: CodeLanguage,
  withMinimap = false,
  tokenize?: (code: string) => Token[],
  place?: CodePlace,
) {
  const at = (offset: number) => Math.min(offset, doc.length);
  const view = new EditorView({
    parent,
    ...(place && { scrollTo: place.scroll }),
    state: EditorState.create({
      doc,
      ...(place && { selection: { anchor: at(place.anchor), head: at(place.head) } }),
      extensions: [
        editable ? editing(handlers, language) : readOnly,
        caretAndSelection,
        languageData(language),
        EditorView.contentAttributes.of({ "aria-label": label }),
        indentGuides,
        marks,
        decorations,
        tokenize ? highlighting(tokenize) : [],
        lineGutter(handlers),
        changePeek(handlers, editable),
        folding,
        keymap.of(foldKeymap),
        scrollPastEnd(),
        problemHover,
        intellisense(() => handlers().symbols?.()),
        search({ top: true, createPanel: hiddenPanel }),
        findKeys,
        minimapOn.init(() => withMinimap),
        minimap(handlers),
        EditorView.updateListener.of((update) => {
          if ((update.docChanged || update.selectionSet) && findIsOpen()) textViewChanged();
        }),
        theme,
        noPanels,
        EditorView.domEventHandlers({
          // Like native editors, a right-click outside the selection moves the caret on press.
          mousedown(event, view) {
            if (event.button !== 2) return false;
            const pos = view.posAtCoords({ x: event.clientX, y: event.clientY });
            if (pos === null) return false;
            const inside = view.state.selection.ranges.some(
              (r) => !r.empty && pos >= r.from && pos <= r.to,
            );
            if (inside) return false;
            view.dispatch({ selection: EditorSelection.cursor(pos), userEvent: "select.pointer" });
            view.focus();
            return true;
          },
          click(event, view) {
            if (event.altKey || view.state.selection.ranges.length > 1) return false;
            if (!view.state.selection.main.empty) return false;
            const pos = view.posAtCoords({ x: event.clientX, y: event.clientY });
            if (pos === null) return false;
            handlers().clickLine(view.state.doc.lineAt(pos).number);
            return false;
          },
        }),
      ],
    }),
  });
  openSearchPanel(view);
  // Asking for a place measures now, so the first frame is already scrolled.
  if (place) view.coordsAtPos(at(place.anchor));
  return view;
}

/** Where someone was in a code view. */
export interface CodePlace {
  anchor: number;
  head: number;
  scroll: ReturnType<EditorView["scrollSnapshot"]>;
  top: number;
}

/**
 * Tells `keep` where the view is as it changes, and scrolls back there when a hidden view shows
 * again: the browser forgets how far a hidden element was scrolled.
 */
export function followPlace(view: EditorView, keep: (place: CodePlace) => void) {
  const scroller = view.scrollDOM;
  let last: CodePlace | undefined;
  let hidden = !scroller.clientHeight;
  const read = () => {
    if (hidden || !scroller.clientHeight) return;
    const { anchor, head } = view.state.selection.main;
    last = { anchor, head, scroll: view.scrollSnapshot(), top: scroller.scrollTop };
    keep(last);
  };
  const sizes = new ResizeObserver(() => {
    const was = hidden;
    hidden = !scroller.clientHeight;
    if (was && !hidden && last) scroller.scrollTop = last.top;
  });
  sizes.observe(scroller);
  scroller.addEventListener("scroll", read, { passive: true });
  return () => {
    read();
    sizes.disconnect();
    scroller.removeEventListener("scroll", read);
  };
}

export function showCode(view: EditorView, code: string, next: CodeMarks) {
  view.dispatch({
    changes: changeTo(view.state.doc.toString(), code),
    effects: setMarks.of(next),
    annotations: [external.of(true), Transaction.addToHistory.of(false)],
  });
}

// Only the part that differs, so the caret and undo history around it stay put.
function changeTo(current: string, code: string) {
  if (current === code) return undefined;
  let start = 0;
  while (start < current.length && start < code.length && current[start] === code[start]) start++;
  let end = 0;
  while (
    end < current.length - start &&
    end < code.length - start &&
    current[current.length - 1 - end] === code[code.length - 1 - end]
  )
    end++;
  return { from: start, to: current.length - end, insert: code.slice(start, code.length - end) };
}

export function replaceText(view: EditorView, code: string) {
  view.dispatch({ changes: changeTo(view.state.doc.toString(), code), userEvent: "input.format" });
}

/** Puts text in, as someone typing it would. */
export function insertText(view: EditorView, at: number, insert: string) {
  view.dispatch({ changes: { from: at, insert }, userEvent: "input.fix" });
  view.focus();
}

export function scrollToLine(view: EditorView, n: number) {
  if (n > view.state.doc.lines) return;
  view.dispatch({
    effects: EditorView.scrollIntoView(view.state.doc.line(n).from, { y: "nearest" }),
  });
}

/** Selects columns `start` to `end` of line `n`, centered, with the focus in the view. */
export function selectInLine(view: EditorView, n: number, start: number, end: number) {
  if (n > view.state.doc.lines) return;
  const line = view.state.doc.line(n);
  const from = Math.min(line.from + start, line.to);
  view.dispatch({
    selection: EditorSelection.single(from, Math.min(line.from + end, line.to)),
    effects: EditorView.scrollIntoView(from, { y: "center" }),
  });
  view.focus();
}

/** Puts the caret at `offset`, centered, with the focus in the view. */
export function placeCaret(view: EditorView, offset: number) {
  const at = Math.min(offset, view.state.doc.length);
  view.dispatch({
    selection: EditorSelection.cursor(at),
    effects: EditorView.scrollIntoView(at, { y: "center" }),
  });
  view.focus();
}

export interface FindSpec {
  search: string;
  caseSensitive: boolean;
  wholeWord: boolean;
  regexp: boolean;
  replace?: string;
}

/** Sets what the view highlights and, with `move`, selects the first match from the caret (never taking focus). */
export function findInCode(view: EditorView, spec: FindSpec, move = true) {
  const query = new SearchQuery(spec);
  view.dispatch({ effects: setSearchQuery.of(query) });
  if (!move || !query.valid) return;
  const { from } = view.state.selection.main;
  const first = (at: number) => {
    const found = query.getCursor(view.state, at).next();
    return found.done ? null : found.value;
  };
  const next = first(from) ?? first(0);
  if (!next) return;
  view.dispatch({
    selection: EditorSelection.single(next.from, next.to),
    effects: EditorView.scrollIntoView(next.from, { y: "center" }),
  });
}

export const clearFind = (view: EditorView) =>
  view.dispatch({ effects: setSearchQuery.of(new SearchQuery({ search: "" })) });

export const stepFind = (view: EditorView, direction: 1 | -1) =>
  (direction > 0 ? findNext : findPrevious)(view);

export const replaceInCode = (view: EditorView, all: boolean) =>
  (all ? replaceAll : replaceNext)(view);

const MATCH_LIMIT = 10000;

/** How many matches, and which one the selection is on (-1 when it isn't on one). */
export function countFind(view: EditorView, spec: FindSpec) {
  const query = new SearchQuery(spec);
  if (!query.valid) return { valid: spec.search === "" || !spec.regexp, total: 0, current: -1 };
  const { from, to } = view.state.selection.main;
  const cursor = query.getCursor(view.state);
  let total = 0;
  let current = -1;
  for (let r = cursor.next(); !r.done && total < MATCH_LIMIT; r = cursor.next()) {
    if (r.value.from === from && r.value.to === to) current = total;
    total++;
  }
  return { valid: true, total, current };
}

const setDiff = StateEffect.define<DiffLine[]>();
const ADDED = lineClass("cm-sp-added");
const REMOVED = lineClass("cm-sp-removed");

class DiffRow extends GutterMarker {
  constructor(override readonly elementClass: string) {
    super();
  }
}
const ADDED_ROW = new DiffRow("cm-sp-added");
const REMOVED_ROW = new DiffRow("cm-sp-removed");

class DiffCell extends GutterMarker {
  constructor(readonly text: string) {
    super();
  }
  eq(other: DiffCell) {
    return other.text === this.text;
  }
  toDOM() {
    return document.createTextNode(this.text);
  }
}

const diffRows = StateField.define<DiffLine[]>({
  create: () => [],
  update: (value, tr) => tr.effects.reduce((v, e) => (e.is(setDiff) ? e.value : v), value),
  provide: (f) => [
    EditorView.decorations.compute([f, "doc"], (state) =>
      Decoration.set(
        changedRows(state, f).map(({ from, kind }) =>
          (kind === "added" ? ADDED : REMOVED).range(from),
        ),
      ),
    ),
    gutterLineClass.compute([f, "doc"], (state) =>
      RangeSet.of(
        changedRows(state, f).map(({ from, kind }) =>
          (kind === "added" ? ADDED_ROW : REMOVED_ROW).range(from),
        ),
      ),
    ),
  ],
});

const changedRows = (state: EditorState, field: StateField<DiffLine[]>) =>
  state
    .field(field)
    .flatMap(({ kind }, i) =>
      kind === "same" || i >= state.doc.lines ? [] : [{ from: state.doc.line(i + 1).from, kind }],
    );

const diffGutter = (name: string, widest: string, text: (line: DiffLine) => string) =>
  gutter({
    class: `cm-sp-diff-${name}`,
    lineMarker(view, block) {
      const line = view.state.field(diffRows)[view.state.doc.lineAt(block.from).number - 1];
      return line ? new DiffCell(text(line)) : null;
    },
    lineMarkerChange: (update) =>
      update.transactions.some((t) => t.effects.some((e) => e.is(setDiff))),
    initialSpacer: () => new DiffCell(widest),
  });

// It isn't a script's tab, so the studio's Find bar doesn't reach it.
const diffFind = [
  search({ top: true }),
  keymap.of([
    // Kept from the studio's shortcuts, or Find would open behind a dialog too.
    { key: "Mod-f", run: openSearchPanel, scope: "editor search-panel", stopPropagation: true },
    {
      key: "Mod-g",
      run: findNext,
      shift: findPrevious,
      scope: "editor search-panel",
      preventDefault: true,
    },
    {
      key: "F3",
      run: findNext,
      shift: findPrevious,
      scope: "editor search-panel",
      preventDefault: true,
    },
    { key: "Escape", run: closeSearchPanel, scope: "editor search-panel", stopPropagation: true },
  ]),
];

const diffTheme = (fill: boolean) =>
  EditorView.theme({
    ...(!fill && { "&": { height: "auto" } }),
    ".cm-sp-diff-old, .cm-sp-diff-new": { minWidth: "2.5rem" },
    ".cm-sp-diff-old .cm-gutterElement, .cm-sp-diff-new .cm-gutterElement": {
      paddingRight: "0.5rem",
      textAlign: "right",
    },
    ".cm-sp-diff-sign": { minWidth: "1rem" },
    ".cm-sp-diff-sign .cm-gutterElement.cm-sp-added": { color: "var(--success)" },
    ".cm-sp-diff-sign .cm-gutterElement.cm-sp-removed": { color: "var(--destructive)" },
    ".cm-line.cm-sp-added, .cm-gutterElement.cm-sp-added": {
      backgroundColor: "color-mix(in oklab, var(--success) 15%, transparent)",
    },
    ".cm-line.cm-sp-removed, .cm-gutterElement.cm-sp-removed": {
      backgroundColor: "color-mix(in oklab, var(--destructive) 15%, transparent)",
    },
    ".cm-panels": {
      borderBottom: "1px solid var(--border)",
      backgroundColor: "var(--popover)",
      color: "var(--popover-fg)",
    },
    ".cm-panel.cm-search": { fontFamily: "var(--font-sans)", padding: "4px 28px 4px 8px" },
    ".cm-textfield, .cm-button": {
      border: "1px solid var(--border)",
      borderRadius: "4px",
      backgroundImage: "none",
      backgroundColor: "transparent",
      color: "inherit",
      fontSize: "12px",
    },
    ".cm-button:hover": { backgroundColor: "var(--accent)", color: "var(--accent-fg)" },
  });

/** A read-only view of code that isn't a script's tab. */
const createReadingView = (
  parent: HTMLElement,
  label: string,
  fill: boolean,
  extensions: Extension,
) =>
  new EditorView({
    parent,
    state: EditorState.create({
      extensions: [
        readOnly,
        caretAndSelection,
        EditorView.contentAttributes.of({ "aria-label": label }),
        extensions,
        theme,
        diffTheme(fill),
      ],
    }),
  });

/** One with its own Find. */
export const createPlainView = (parent: HTMLElement, label: string, extensions: Extension) =>
  createReadingView(parent, label, true, [diffFind, extensions]);

const signGutter = diffGutter("sign", "+", ({ kind }) =>
  kind === "added" ? "+" : kind === "removed" ? "-" : "",
);

/** A diff to read: a read-only code view whose added and removed lines have a color. */
export const createDiffView = (parent: HTMLElement, label: string, fill: boolean) =>
  createReadingView(parent, label, fill, [
    diffFind,
    diffRows,
    diffGutter("old", "999", (line) => String(line.old ?? "")),
    diffGutter("new", "999", (line) => String(line.new ?? "")),
    signGutter,
  ]);

/** The change peek's old lines. It's inside a code view, whose own Find covers it. */
export const createRemovedView = (parent: HTMLElement, label: string) =>
  createReadingView(parent, label, false, [diffRows, signGutter]);

export function showDiff(view: EditorView, lines: DiffLine[]) {
  const text = lines.map((line) => line.text.replaceAll("\r", "")).join("\n");
  view.dispatch({
    changes: changeTo(view.state.doc.toString(), text),
    effects: setDiff.of(lines),
  });
}
