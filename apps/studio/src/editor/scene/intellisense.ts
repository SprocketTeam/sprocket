import {
  acceptCompletion,
  completionStatus,
  currentCompletions,
  pickedCompletion,
  startCompletion,
  type Completion,
  type CompletionContext,
  type CompletionResult,
  type CompletionSource,
} from "@codemirror/autocomplete";
import {
  EditorSelection,
  Prec,
  StateEffect,
  StateField,
  type EditorState,
  type Extension,
} from "@codemirror/state";
import { EditorView, hoverTooltip, keymap, showTooltip, type Tooltip } from "@codemirror/view";
import {
  RiBox3Line,
  RiBracesLine,
  RiBracketsLine,
  RiBroadcastLine,
  RiCodeSSlashLine,
  RiFlashlightLine,
  RiFunctionLine,
  RiLockLine,
  RiNodeTree,
  RiPriceTag3Line,
  RiShapesLine,
  RiStackLine,
  RiText,
  type RemixiconComponentType,
} from "@remixicon/react";
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";

import {
  assetHints,
  thumbnail,
  valueCompletions,
  type StringValues,
  type ValueCompletion,
} from "./stringValues.ts";

export type SymbolKind =
  | "keyword"
  | "function"
  | "method"
  | "variable"
  | "constant"
  | "property"
  | "class"
  | "type"
  | "node"
  | "signal"
  | "event"
  | "namespace"
  | "value"
  | "word";

export interface CodeSymbol {
  name: string;
  kind: SymbolKind;
  /** Its type, or a call's inputs and result: `number`, `(text): void`. */
  detail?: string;
  doc?: string;
  /** Where it comes from: "Intrinsic", "Variable in Player.ts", "Sprite property". */
  origin?: string;
  /** The owner of the members its value has, for what follows a `.`. */
  of?: string;
  /** Declared in this file, so Go to Definition can find it. */
  declared?: boolean;
  /** What picking it types, when not its name (`this.score`). */
  insert?: string;
  /** A parameter or a `let` inside a function, offered only where it's in scope. */
  local?: boolean;
  /** A class's constructor inputs, for `new Foo(`: `(hp: number)`. */
  init?: string;
}

export interface CodeSymbols {
  global: CodeSymbol[];
  /** Names that fit where a type goes, after `:`. */
  types: CodeSymbol[];
  members: Map<string, CodeSymbol[]>;
  /** The owner of a name's members; `this` depends on the class it's in. */
  ownerOf: (name: string, enclosingClass?: string) => string | undefined;
  /** What quoted text can name, like the project's images. */
  values?: StringValues;
}

const ICONS: Record<SymbolKind, { icon: RemixiconComponentType; color: string }> = {
  keyword: { icon: RiCodeSSlashLine, color: "var(--syntax-control)" },
  function: { icon: RiFunctionLine, color: "var(--syntax-function)" },
  method: { icon: RiBox3Line, color: "var(--syntax-function)" },
  variable: { icon: RiBracketsLine, color: "var(--syntax-variable)" },
  constant: { icon: RiLockLine, color: "var(--syntax-variable)" },
  property: { icon: RiPriceTag3Line, color: "var(--syntax-variable)" },
  class: { icon: RiShapesLine, color: "var(--syntax-list)" },
  type: { icon: RiBracesLine, color: "var(--syntax-list)" },
  node: { icon: RiNodeTree, color: "var(--syntax-looks)" },
  signal: { icon: RiBroadcastLine, color: "var(--syntax-event)" },
  event: { icon: RiFlashlightLine, color: "var(--syntax-event)" },
  namespace: { icon: RiStackLine, color: "var(--syntax-operator)" },
  value: { icon: RiText, color: "var(--syntax-variable)" },
  word: { icon: RiText, color: "var(--muted-fg)" },
};

const KIND_NAMES: Record<SymbolKind, string> = {
  keyword: "Keyword",
  function: "Function",
  method: "Method",
  variable: "Variable",
  constant: "Constant",
  property: "Property",
  class: "Class",
  type: "Type",
  node: "Node",
  signal: "Signal",
  event: "Event",
  namespace: "Built-in object",
  value: "Value",
  word: "Word in this file",
};

// Higher sorts first among equal matches: what the script declares, then the scene, then the language.
const BOOST: Record<SymbolKind, number> = {
  variable: 4,
  constant: 4,
  property: 4,
  method: 3,
  function: 3,
  signal: 3,
  node: 2,
  class: 2,
  type: 1,
  event: 1,
  namespace: 1,
  keyword: 0,
  value: 0,
  word: -10,
};

const iconTemplates = new Map<SymbolKind, Element>();

// Each icon is drawn by React once, then copied for every row.
function iconFor(kind: SymbolKind): Node {
  let template = iconTemplates.get(kind);
  if (!template) {
    const host = document.createElement("span");
    const root = createRoot(host);
    flushSync(() =>
      root.render(createElement(ICONS[kind].icon, { size: 14, "aria-hidden": true })),
    );
    template = host.firstElementChild ?? document.createElement("span");
    root.unmount();
    iconTemplates.set(kind, template);
  }
  const box = document.createElement("span");
  box.className = "cm-sp-icon";
  box.style.color = ICONS[kind].color;
  box.append(template.cloneNode(true));
  return box;
}

interface Scanned {
  code: boolean;
  /** Open brackets around the end, innermost last; `${` is a template's hole. */
  open: { char: string; at: number; commas: number }[];
}

/** Whether `end` is in code, not a string or comment, and which brackets are open there. */
function scan(text: string, end: number, words?: Set<string>, skip?: number): Scanned {
  const open: Scanned["open"] = [];
  let state: "code" | "line" | "block" | '"' | "'" | "`" = "code";
  let i = 0;
  while (i < end) {
    const c = text[i];
    const n = text[i + 1];
    if (state === "code") {
      if (words && /[A-Za-z_$]/.test(c!) && !/[\w$]/.test(text[i - 1] ?? "")) {
        const word = /^[A-Za-z_$][\w$]*/.exec(text.slice(i, i + 64))![0];
        if (word.length > 2 && i !== skip) words.add(word);
        i += word.length;
        continue;
      }
      if (c === "/" && n === "/") state = "line";
      else if (c === "/" && n === "*") state = "block";
      else if (c === '"' || c === "'" || c === "`") state = c;
      else if (c === "{" || c === "(" || c === "[") open.push({ char: c, at: i, commas: 0 });
      else if (c === "," && open.length) open[open.length - 1]!.commas++;
      else if (c === "}" || c === ")" || c === "]") {
        if (open.pop()?.char === "${") state = "`";
      }
      i += state === "line" || state === "block" ? 2 : 1;
    } else if (state === "line") {
      if (c === "\n") state = "code";
      i++;
    } else if (state === "block") {
      if (c === "*" && n === "/") {
        state = "code";
        i += 2;
      } else i++;
    } else if (c === "\\") i += 2;
    else if (c === state) {
      state = "code";
      i++;
    } else if (state === "`" && c === "$" && n === "{") {
      open.push({ char: "${", at: i, commas: 0 });
      state = "code";
      i += 2;
    } else {
      if (c === "\n" && state !== "`") state = "code";
      i++;
    }
  }
  return { code: state === "code", open };
}

const MODIFIERS = "(?:(?:public|private|protected|static|readonly|async|get|set)\\s+)*";

const NOT_CALLS = new Set([
  "if",
  "while",
  "switch",
  "for",
  "catch",
  "return",
  "await",
  "typeof",
  "void",
  "delete",
  "in",
  "of",
  "do",
  "else",
  "function",
  "new",
]);
const HEAD_END = /^\s*(?::[^={};]*)?(=>|\{)/;

/** A list's parts, split at the commas outside brackets. */
function splitTop(list: string) {
  const parts: string[] = [];
  let depth = 0;
  let part = "";
  for (const c of list) {
    if ("([{<".includes(c)) depth++;
    else if (")]}>".includes(c)) depth--;
    if (c === "," && depth === 0) {
      parts.push(part);
      part = "";
    } else part += c;
  }
  parts.push(part);
  return parts;
}

/** The names an input list declares: `(a: number, ...rest)` gives a and rest. */
function paramNames(list: string) {
  return splitTop(list).flatMap((p) => {
    const m = /^\s*(?:\.\.\.)?(?:(?:public|private|protected|readonly)\s+)*([A-Za-z_$][\w$]*)/.exec(
      p,
    );
    return m ? [m[1]!] : [];
  });
}

/** The text with strings and comments blanked (quotes kept), so positions still match. */
function codeOnly(text: string) {
  const out: string[] = [];
  let state: "code" | "line" | "block" | '"' | "'" | "`" = "code";
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    const n = text[i + 1];
    if (state === "code") {
      if (c === "/" && (n === "/" || n === "*")) {
        state = n === "/" ? "line" : "block";
        out.push("  ");
        i++;
        continue;
      }
      if (c === '"' || c === "'" || c === "`") state = c;
      out.push(c);
    } else if (state === "line") {
      if (c === "\n") state = "code";
      out.push(c === "\n" ? c : " ");
    } else if (state === "block" && c === "*" && n === "/") {
      state = "code";
      out.push("  ");
      i++;
    } else if (state !== "block" && c === "\\" && n !== undefined) {
      out.push(n === "\n" ? " \n" : "  ");
      i++;
    } else if (c === state) {
      state = "code";
      out.push(c);
    } else {
      if (c === "\n" && state !== "`" && state !== "block") state = "code";
      out.push(c === "\n" ? c : " ");
    }
  }
  return out.join("");
}

const CONTINUES_AFTER = /[,=+\-*/%&|?:<>!(.[{]/;
const CONTINUES_BEFORE = /[.,=+\-*/%&|?:>]/;

/** Whether a line break at `at` ends the statement, as automatic semicolons do. */
function endsStatement(code: string, at: number) {
  const before = /\S(?=\s*$)/.exec(code.slice(Math.max(0, at - 64), at))?.[0];
  const after = /\S/.exec(code.slice(at, at + 64))?.[0];
  return !(before && CONTINUES_AFTER.test(before)) && !(after && CONTINUES_BEFORE.test(after));
}

interface Declared {
  names: { name: string; at: number }[];
  /** Where a name being declared starts (or would), so nothing pops up there. */
  slots: Set<number>;
}

/** What the `let`, `const` or `var` ending at `start` declares, read up to `limit`: `let a = 1, { b, c: [d] } = p` gives a, b and d. */
function declaration(code: string, start: number, limit: number): Declared {
  const names: Declared["names"] = [];
  const slots = new Set<number>();
  let i = start;
  const space = () => {
    while (i < limit && /\s/.test(code[i]!)) i++;
  };
  const word = () => /^[A-Za-z_$][\w$]*/.exec(code.slice(i, i + 64))?.[0];
  // A value or type: up to a comma, semicolon, closing bracket or statement end at its level.
  const skip = (type: boolean) => {
    let depth = 0;
    let angle = 0;
    for (; i < limit; i++) {
      const c = code[i]!;
      if (c === "(" || c === "[" || c === "{") depth++;
      else if (c === ")" || c === "]" || c === "}") {
        if (!depth--) return;
      } else if (c === "<" && /[\w$]/.test(code[i - 1] ?? "")) angle++;
      else if (c === ">" && angle && code[i - 1] !== "=") angle--;
      else if (!depth && !angle) {
        if (c === "," || c === ";") return;
        if (type && c === "=" && code[i + 1] !== ">") return;
        if (c === "\n" && endsStatement(code, i)) return;
      }
    }
  };
  const pattern = (): void => {
    space();
    slots.add(i);
    if (i >= limit) return;
    const name = word();
    if (name) {
      names.push({ name, at: i });
      i += name.length;
    } else if (code[i] === "{" || code[i] === "[") entries(code[i++] === "{" ? "}" : "]");
  };
  const entries = (close: string) => {
    for (;;) {
      space();
      if (i >= limit) return void slots.add(i);
      const c = code[i]!;
      if (c === close) return void i++;
      if (c === ",") {
        i++;
        continue;
      }
      if (code.startsWith("...", i)) {
        i += 3;
        pattern();
      } else if (close === "]") pattern();
      else {
        const at = i;
        const key = word();
        if (key) {
          slots.add(at);
          i += key.length;
        } else if (c === '"' || c === "'") i = code.indexOf(c, i + 1) + 1 || limit;
        else if (c === "[") {
          i++;
          skip(false);
          i++;
        } else return;
        space();
        if (code[i] === ":") {
          i++;
          pattern();
        } else if (key) names.push({ name: key, at });
      }
      space();
      if (code[i] === "=") {
        i++;
        skip(false);
        space();
      }
      if (i >= limit) return;
      if (code[i] !== "," && code[i] !== close) return;
    }
  };
  for (;;) {
    pattern();
    space();
    if (code[i] === ":" && i < limit) {
      i++;
      skip(true);
    }
    if (code[i] === "=" && i < limit) {
      i++;
      skip(false);
    }
    if (code[i] !== "," || i >= limit) break;
    i++;
  }
  return { names, slots };
}

const DECLARES = /\b(?:let|const|var)\b(?![\w$])/g;

type Frame = { char: string; names: string[]; header?: string; at: number };

/** The locals in scope at `end`: inputs of the functions around it and `let`s declared above it in enclosing blocks. */
export function localsAt(text: string, end: number): Set<string> {
  const frames: Frame[] = [];
  let pending: string[] | undefined;
  let code: string | undefined;
  let state: "code" | "line" | "block" | '"' | "'" | "`" = "code";
  // A brace-less body (`x => x + 1`, `for (...) a();`) ends at the next `,` or `;` at its level.
  const popBodies = () => {
    while (frames[frames.length - 1]?.char === "=>") frames.pop();
  };
  const enter = (names: string[], after: number) => {
    if (/^\s*\{/.test(text.slice(after, end))) pending = names;
    else frames.push({ char: "=>", names, at: after });
  };
  let i = 0;
  while (i < end) {
    const c = text[i]!;
    const n = text[i + 1];
    if (state === "code") {
      if (/[A-Za-z_$]/.test(c) && !/[\w$]/.test(text[i - 1] ?? "")) {
        const word = /^[A-Za-z_$][\w$]*/.exec(text.slice(i, i + 64))![0];
        i += word.length;
        if (word === "let" || word === "const" || word === "var") {
          code ??= codeOnly(text);
          const { names } = declaration(code, i, end);
          frames[frames.length - 1]?.names.push(...names.map((n) => n.name));
          continue;
        }
        const arrow = /^\s*=>\s*/.exec(text.slice(i, end));
        if (arrow && !/\.\s*$/.test(text.slice(0, i - word.length))) {
          i += arrow[0].length;
          enter([word], i);
        }
        continue;
      }
      if (c === "/" && n === "/") state = "line";
      else if (c === "/" && n === "*") state = "block";
      else if (c === '"' || c === "'" || c === "`") state = c;
      else if (c === "{") {
        frames.push({ char: c, names: pending ?? [], at: i });
        pending = undefined;
      } else if (c === "(" || c === "[") {
        const header = /([A-Za-z_$][\w$]*)?\s*$/.exec(text.slice(Math.max(0, i - 64), i))?.[1];
        frames.push({ char: c, names: [], header, at: i });
        pending = undefined;
      } else if (c === ")") {
        popBodies();
        const frame = frames.pop();
        const head = HEAD_END.exec(text.slice(i + 1, end));
        const before = text.slice(0, frame?.at ?? 0);
        if (frame?.header === "for") enter(frame.names, i + 1);
        else if (frame?.header === "catch") enter(paramNames(text.slice(frame.at + 1, i)), i + 1);
        else if (frame && head?.[1] === "=>") {
          i += head[0].length + 1;
          enter(paramNames(text.slice(frame.at + 1, i - head[0].length - 1)), i);
          continue;
        } else if (
          frame &&
          head &&
          (/\bfunction\s*\*?\s*[\w$]*\s*$/.test(before) ||
            (frame.header && !NOT_CALLS.has(frame.header)))
        )
          pending = paramNames(text.slice(frame.at + 1, i));
      } else if (c === "}" || c === "]") {
        popBodies();
        if (frames.pop()?.char === "${") state = "`";
      } else if (c === "," || c === ";") {
        if (frames[frames.length - 1]?.char === "=>") frames.pop();
        if (c === ";") pending = undefined;
      }
      i += state === "line" || state === "block" ? 2 : 1;
    } else if (state === "line") {
      if (c === "\n") state = "code";
      i++;
    } else if (state === "block") {
      if (c === "*" && n === "/") {
        state = "code";
        i += 2;
      } else i++;
    } else if (c === "\\") i += 2;
    else if (c === state) {
      state = "code";
      i++;
    } else if (state === "`" && c === "$" && n === "{") {
      frames.push({ char: "${", names: [], at: i });
      state = "code";
      i += 2;
    } else {
      if (c === "\n" && state !== "`") state = "code";
      i++;
    }
  }
  return new Set(frames.flatMap((f) => f.names));
}
const MEMBER_START = new RegExp(`^\\s*${MODIFIERS}$`);
const METHOD_HEAD = new RegExp(`^\\s*${MODIFIERS}[\\w$]+\\s*$`);

type Where =
  | { kind: "none" }
  | { kind: "names"; classOnly?: boolean }
  | { kind: "types" }
  | { kind: "member"; chain: string[] };

const lineBefore = (text: string, at: number) => text.slice(text.lastIndexOf("\n", at - 1) + 1, at);

function classOf(text: string, open: Scanned["open"]) {
  for (let i = open.length - 1; i >= 0; i--) {
    const o = open[i]!;
    if (o.char !== "{") continue;
    const name = /\bclass\s+([\w$]+)[^{]*$/.exec(lineBefore(text, o.at))?.[1];
    if (name) return name;
  }
  return undefined;
}

/** Whether `from` is where a `let`, `const` or `var` names something: `let a = 1, b`, `let { a, b }`. */
function declaresAt(text: string, from: number) {
  const code = codeOnly(text.slice(0, from));
  const starts = [...code.matchAll(DECLARES)].slice(-4).reverse();
  return starts.some((m) => declaration(code, m.index + m[0].length, from).slots.has(from));
}

/** What fits where a name starts at `from`, or nothing where a name is being declared. */
function whereAt(text: string, from: number): Where {
  const { code, open } = scan(text, from);
  if (!code) return { kind: "none" };
  const before = lineBefore(text, from);
  if (/^\s*(import|export\s*\{)/.test(before)) return { kind: "none" };
  // A name being declared, not used.
  if (/\b(function|class|let|const|var|type|interface|enum|catch\s*\()\s*\*?\s*$/.test(before))
    return { kind: "none" };
  if (declaresAt(text, from)) return { kind: "none" };

  const member = /((?:[A-Za-z_$][\w$]*\s*\.\s*)*[A-Za-z_$][\w$]*)\s*\.\s*$/.exec(before);
  if (member) return { kind: "member", chain: member[1]!.split(".").map((s) => s.trim()) };
  // After a number, a call or an index, the value isn't known.
  if (/[\w$)\]]\s*\.\s*$/.test(before) || /\d\.$/.test(before)) return { kind: "none" };

  if (/\b(new)\s+$/.test(before)) return { kind: "names", classOnly: true };
  if (/\b(extends|implements|as)\s+$/.test(before)) return { kind: "types" };
  if (/\b(let|const|var)\s+[\w$]+\s*:\s*$/.test(before)) return { kind: "types" };

  const inner = open[open.length - 1];
  const header = inner ? lineBefore(text, inner.at) : "";
  const inClassBody = inner?.char === "{" && /\bclass\s+[\w$]+[^{]*$/.test(header);

  if (inClassBody) {
    if (MEMBER_START.test(before)) return { kind: "none" };
    if (new RegExp(`^\\s*${MODIFIERS}[\\w$]+\\??\\s*:\\s*$`).test(before)) return { kind: "types" };
    if (/\)\s*:\s*$/.test(before)) return { kind: "types" };
  }

  // A declaration's inputs: names are new, types follow `:`, defaults follow `=`.
  if (inner?.char === "(") {
    const outer = open[open.length - 2];
    const outerHeader = outer ? lineBefore(text, outer.at) : "";
    const methodHead =
      outer?.char === "{" && /\bclass\s+[\w$]+[^{]*$/.test(outerHeader) && METHOD_HEAD.test(header);
    if (
      /\bfunction\s*\*?\s*[\w$]*\s*$/.test(header) ||
      /\bconstructor\s*$/.test(header) ||
      methodHead
    ) {
      const part =
        text
          .slice(inner.at + 1, from)
          .split(",")
          .pop() ?? "";
      if (part.includes("=")) return { kind: "names" };
      if (part.includes(":")) return { kind: "types" };
      return { kind: "none" };
    }
  }
  if (/\)\s*:\s*$/.test(before) && /\bfunction\b/.test(before)) return { kind: "types" };

  // An object's key: `{ x: 1, y` names a new field.
  if (inner?.char === "{" && /((?<![=!<>])=|[(,:[?]|\breturn)\s*$/.test(header)) {
    const part =
      text
        .slice(inner.at + 1, from)
        .split(",")
        .pop() ?? "";
    if (!part.includes(":")) return { kind: "none" };
  }
  return { kind: "names" };
}

function membersOf(symbols: CodeSymbols, chain: string[], enclosingClass?: string) {
  let owner = symbols.ownerOf(chain[0]!, enclosingClass);
  for (const name of chain.slice(1)) {
    if (!owner) return undefined;
    owner = symbols.members.get(owner)?.find((m) => m.name === name)?.of;
  }
  return owner ? symbols.members.get(owner) : undefined;
}

function docDOM(text: string) {
  const doc = document.createElement("div");
  doc.className = "cm-sp-info-doc";
  text.split("`").forEach((part, i) => {
    if (i % 2) {
      const code = document.createElement("code");
      code.textContent = part;
      doc.append(code);
    } else doc.append(part);
  });
  return doc;
}

function infoDOM(symbol: CodeSymbol, line?: number) {
  const el = document.createElement("div");
  el.className = "cm-sp-info";
  const head = document.createElement("div");
  head.className = "cm-sp-info-head";
  head.append(iconFor(symbol.kind));
  const sig = document.createElement("code");
  const detail = symbol.detail ?? "";
  sig.textContent = `${symbol.name}${detail.startsWith("(") || detail.startsWith("{") ? "" : detail ? ": " : ""}${detail}`;
  head.append(sig);
  el.append(head);
  if (symbol.doc) el.append(docDOM(symbol.doc));
  const origin = document.createElement("div");
  origin.className = "cm-sp-info-origin";
  const kind = KIND_NAMES[symbol.kind];
  // "Variable in Ball.ts" already says what it is.
  const said = symbol.origin?.toLowerCase().startsWith(kind.toLowerCase());
  origin.textContent = [said ? undefined : kind, symbol.origin, line && `line ${line}`]
    .filter(Boolean)
    .join(", ");
  el.append(origin);
  return el;
}

/** Picking a member also fixes the case of the name before its dot: `store.user` to `Store.userName`. */
function fixingOwner(symbol: CodeSymbol, at: number, owner: string): Completion["apply"] {
  return (view, completion, from, to) =>
    view.dispatch({
      changes: [
        { from: at, to: at + owner.length, insert: owner },
        { from, to, insert: symbol.name },
      ],
      selection: { anchor: from + symbol.name.length },
      userEvent: "input.complete",
      annotations: pickedCompletion.of(completion),
    });
}

function option(symbol: CodeSymbol, view: EditorView | undefined): Completion {
  return {
    label: symbol.name,
    type: symbol.kind,
    detail: symbol.detail && symbol.detail.length <= 28 ? symbol.detail : undefined,
    boost: BOOST[symbol.kind] + (symbol.declared ? 1 : 0),
    ...(symbol.insert && { apply: symbol.insert }),
    info: () => {
      const v = view;
      const at = v && symbol.declared ? definitionOf(v.state.doc.toString(), symbol.name) : null;
      return infoDOM(symbol, at === null || !v ? undefined : v.state.doc.lineAt(at).number);
    },
  };
}

// Names written in the file that the program doesn't know yet, like one just typed; strings and comments left out.
function codeWords(text: string, skip: number) {
  const words = new Set<string>();
  scan(text, text.length, words, skip);
  return words;
}

/** Where a name is declared in the file: a function, class, variable, field, method or input. */
export function definitionOf(text: string, name: string, near?: number): number | null {
  const n = name.replace(/[$]/g, "\\$");
  const patterns = [
    new RegExp(`\\b(?:function|class|type|interface|enum)\\s+(${n})\\b`, "g"),
    DECLARES,
    new RegExp(`^[ \\t]*${MODIFIERS}(${n})\\s*[(:=;?<]`, "gm"),
  ];
  const code = codeOnly(text);
  for (const re of patterns)
    for (const m of (re === DECLARES ? code : text).matchAll(re)) {
      if (re === DECLARES) {
        const found = declaration(code, m.index + m[0].length, code.length).names;
        const at = found.find((d) => d.name === name)?.at;
        if (at !== undefined) return at;
        continue;
      }
      const at =
        m.index +
        m[0].indexOf(m[1]!, m[0].length - m[1]!.length - 4 < 0 ? 0 : m[0].lastIndexOf(m[1]!) - 0);
      if (scan(text, at).code) return at;
    }
  if (near === undefined) return null;
  // An input or a loop's name: the nearest one above.
  let found: number | null = null;
  for (const m of text.slice(0, near).matchAll(new RegExp(`[(,]\\s*(${n})\\s*[:?,)=]`, "g"))) {
    const at = m.index + m[0].lastIndexOf(m[1]!);
    if (scan(text, at).code) found = at;
  }
  return found;
}

/** Names that fit where the caret is, or none where a name is being declared. */
export function symbolSource(get: () => CodeSymbols | undefined): CompletionSource {
  return (context: CompletionContext): CompletionResult | null => {
    const symbols = get();
    if (!symbols) return null;
    const values = valueCompletions(context, symbols.values);
    if (values) return values;
    const word = context.matchBefore(/[A-Za-z_$][\w$]*/);
    const text = context.state.doc.toString();
    const afterDot = /\.\s*$/.test(text.slice(Math.max(0, context.pos - 2), context.pos));
    if (!word && !context.explicit && !afterDot) return null;
    const from = word?.from ?? context.pos;
    // A word typed right after a digit is part of a number, like 1e5.
    if (/[\d]$/.test(text.slice(0, from))) return null;
    const where = whereAt(text, from);
    let list: CodeSymbol[];
    if (where.kind === "none") return null;
    if (where.kind === "member") {
      const members = membersOf(symbols, where.chain, classOf(text, scan(text, from).open));
      if (!members?.length) {
        const [head, ...rest] = where.chain as [string, ...string[]];
        const at = from - where.chain.join(".").length - 1;
        const owner = symbols.global.find(
          (s) => s.of && s.name.toLowerCase() === head.toLowerCase(),
        );
        if (!owner || !text.startsWith(head, at)) return null;
        const found = membersOf(symbols, [owner.name, ...rest]);
        if (!found?.length) return null;
        const options = found.map((s) => ({
          ...option(s, context.view),
          apply: fixingOwner(s, at, owner.name),
        }));
        return { from, options, validFor: /^[\w$]*$/ };
      }
      list = members;
    } else if (where.kind === "types") list = symbols.types;
    else {
      list = where.classOnly
        ? symbols.types.filter((s) => s.kind === "class")
        : [...symbols.global];
      if (!where.classOnly) {
        const known = new Set(list.map((s) => s.name));
        const inScope = localsAt(text, from);
        list = list.filter((s) => !s.local || inScope.has(s.name));
        for (const w of codeWords(text, from))
          if (!known.has(w)) list.push({ name: w, kind: "word" });
      }
    }
    const seen = new Set<string>();
    const options = list
      .filter((s) => !seen.has(s.name) && seen.add(s.name))
      .map((s) => option(s, context.view));
    return { from, options, validFor: /^[\w$]*$/ };
  };
}

export interface Signature {
  symbol: CodeSymbol;
  /** Where the call's `(` is. */
  at: number;
  params: string[];
  returns: string;
  /** The input being typed, or -1 past the last. */
  active: number;
  /** A constructor: `new Foo(`. */
  made?: boolean;
}

/** The call whose parentheses the caret is in, its inputs, and which one is being typed. */
export function signatureAt(text: string, pos: number, symbols: CodeSymbols): Signature | null {
  const { code, open } = scan(text, pos);
  if (!code) return null;
  let call: Scanned["open"][number] | undefined;
  for (let i = open.length - 1; i >= 0 && !call; i--) {
    if (open[i]!.char === "(") call = open[i];
    else if (open[i]!.char !== "[") return null;
  }
  if (!call) return null;
  const callee = /((?:[A-Za-z_$][\w$]*\s*\.\s*)*[A-Za-z_$][\w$]*)\s*$/.exec(text.slice(0, call.at));
  if (!callee) return null;
  const chain = callee[1]!.split(".").map((s) => s.trim());
  const name = chain[chain.length - 1]!;
  if (NOT_CALLS.has(name) || whereAt(text, callee.index).kind === "none") return null;
  const made = chain.length === 1 && /\bnew\s+$/.test(text.slice(0, callee.index));
  const callable = (s: CodeSymbol) => s.name === name && !!s.detail?.startsWith("(");
  const symbol = made
    ? symbols.global.find((s) => s.name === name && s.init)
    : chain.length === 1
      ? symbols.global.find(callable)
      : membersOf(symbols, chain.slice(0, -1), classOf(text, open))?.find(callable);
  if (!symbol) return null;
  const detail = made ? symbol.init! : symbol.detail!;
  let depth = 0;
  let close = 0;
  for (; close < detail.length; close++) {
    if ("([{".includes(detail[close]!)) depth++;
    else if (")]}".includes(detail[close]!) && --depth === 0) break;
  }
  const inside = detail.slice(1, close).trim();
  const params = inside ? splitTop(inside).map((p) => p.trim()) : [];
  const last = params.length - 1;
  const active = params[last]?.startsWith("...")
    ? Math.min(call.commas, last)
    : call.commas <= last
      ? call.commas
      : -1;
  return { symbol, at: call.at, params, returns: detail.slice(close + 1), active, made };
}

function signatureDOM(sig: Signature) {
  const el = document.createElement("div");
  el.className = "cm-sp-info";
  const head = document.createElement("div");
  head.className = "cm-sp-info-head";
  const code = document.createElement("code");
  code.append(`${sig.made ? "new " : ""}${sig.symbol.name}(`);
  sig.params.forEach((p, i) => {
    if (i) code.append(", ");
    const part = document.createElement("span");
    if (i === sig.active) part.className = "cm-sp-sig-active";
    part.textContent = p;
    code.append(part);
  });
  code.append(`)${sig.returns}`);
  head.append(code);
  el.append(head);
  if (sig.symbol.doc) el.append(docDOM(sig.symbol.doc));
  return el;
}

const openSignature = StateEffect.define<null>();
const closeSignature = StateEffect.define<null>();

interface SignatureState {
  key: string;
  tooltip: Tooltip;
}

/** A call's inputs above it while typing them, the current one marked; Mod-Shift-Space shows it. */
function signatureHelp(get: () => CodeSymbols | undefined): Extension {
  const field = StateField.define<SignatureState | null>({
    create: () => null,
    update(value, tr) {
      if (tr.effects.some((e) => e.is(closeSignature))) return null;
      let typed = false;
      if (tr.isUserEvent("input"))
        tr.changes.iterChanges((_a, _b, _c, _d, inserted) => {
          if (/[(,]/.test(inserted.toString())) typed = true;
        });
      const asked = tr.effects.some((e) => e.is(openSignature));
      if (!value && !typed && !asked) return null;
      if (value && !typed && !asked && !tr.docChanged && !tr.selection) return value;
      const symbols = get();
      const { main } = tr.state.selection;
      const sig =
        symbols && main.empty ? signatureAt(tr.state.doc.toString(), main.head, symbols) : null;
      if (!sig) return null;
      const key = `${sig.at}:${sig.symbol.name}:${sig.active}`;
      if (value?.key === key) return value;
      return {
        key,
        tooltip: { pos: sig.at, above: true, create: () => ({ dom: signatureDOM(sig) }) },
      };
    },
    provide: (f) => showTooltip.from(f, (v) => v?.tooltip ?? null),
  });
  return [
    field,
    keymap.of([
      {
        key: "Mod-Shift-Space",
        run: (view) => {
          view.dispatch({ effects: openSignature.of(null) });
          return true;
        },
      },
      {
        key: "Escape",
        run: (view) => {
          if (!view.state.field(field)) return false;
          view.dispatch({ effects: closeSignature.of(null) });
          return true;
        },
      },
    ]),
    EditorView.domEventHandlers({
      blur(_event, view) {
        if (view.state.field(field)) view.dispatch({ effects: closeSignature.of(null) });
      },
    }),
  ];
}

const askedFor = StateEffect.define<null>();
const closeNone = StateEffect.define<null>();

type Asked = { waiting: boolean; tooltip: Tooltip | null };
const NOT_ASKED: Asked = { waiting: false, tooltip: null };

function noSuggestionsDOM() {
  const dom = document.createElement("div");
  dom.className = "cm-sp-hover";
  dom.setAttribute("role", "status");
  dom.textContent = "No suggestions";
  return { dom };
}

const noneField = StateField.define<Asked>({
  create: () => NOT_ASKED,
  update(value, tr) {
    if (tr.effects.some((e) => e.is(askedFor))) return { waiting: true, tooltip: null };
    if (value === NOT_ASKED) return value;
    if (tr.docChanged || tr.selection || tr.effects.some((e) => e.is(closeNone))) return NOT_ASKED;
    if (!value.waiting || completionStatus(tr.state) === "pending") return value;
    if (currentCompletions(tr.state).length) return NOT_ASKED;
    const pos = tr.state.selection.main.head;
    return { waiting: false, tooltip: { pos, create: noSuggestionsDOM } };
  },
  provide: (f) => showTooltip.from(f, (v) => v.tooltip),
});

/** Opens suggestions because someone asked, so an empty list says so. */
export function askForSuggestions(view: EditorView) {
  if (startCompletion(view)) view.dispatch({ effects: askedFor.of(null) });
}

export const noSuggestions: Extension = [
  noneField,
  keymap.of([
    {
      key: "Escape",
      run: (view) => {
        if (!view.state.field(noneField).tooltip) return false;
        view.dispatch({ effects: closeNone.of(null) });
        return true;
      },
    },
  ]),
  EditorView.domEventHandlers({
    blur(_event, view) {
      if (view.state.field(noneField) !== NOT_ASKED) view.dispatch({ effects: closeNone.of(null) });
    },
  }),
];

/** The symbol a name at `pos` stands for, and where the name is. */
function symbolAt(state: EditorState, symbols: CodeSymbols, pos: number) {
  const line = state.doc.lineAt(pos);
  const offset = pos - line.from;
  let start = offset;
  let end = offset;
  while (start > 0 && /[\w$]/.test(line.text[start - 1]!)) start--;
  while (end < line.text.length && /[\w$]/.test(line.text[end]!)) end++;
  if (start === end || /^\d/.test(line.text.slice(start))) return null;
  const name = line.text.slice(start, end);
  const from = line.from + start;
  const text = state.doc.toString();
  const where = whereAt(text, from);
  const scanned = scan(text, from);
  if (!scanned.code) return null;
  let symbol: CodeSymbol | undefined;
  if (where.kind === "member")
    symbol = membersOf(symbols, where.chain, classOf(text, scanned.open))?.find(
      (s) => s.name === name,
    );
  else
    symbol =
      symbols.global.find((s) => s.name === name && s.kind !== "word") ??
      symbols.types.find((s) => s.name === name);
  if (!symbol && name === "this") symbol = symbols.global.find((s) => s.name === "this");
  return symbol ? { symbol, from, to: line.from + end } : null;
}

function goToDefinition(get: () => CodeSymbols | undefined) {
  return (view: EditorView, pos = view.state.selection.main.head) => {
    const symbols = get();
    if (!symbols) return false;
    const found = symbolAt(view.state, symbols, pos);
    const name = found?.symbol.name ?? null;
    if (!found || !name) return false;
    const text = view.state.doc.toString();
    const at =
      found.symbol.declared || found.symbol.kind === "variable"
        ? definitionOf(text, name, pos)
        : null;
    if (at === null) return false;
    view.dispatch({
      selection: EditorSelection.range(at, at + name.length),
      scrollIntoView: true,
      userEvent: "select",
    });
    return true;
  };
}

/** Go to Definition (F12, or Cmd/Ctrl-click), a name's explanation on hover, and Tab to take a completion. */
export function intellisense(get: () => CodeSymbols | undefined): Extension {
  const jump = goToDefinition(get);
  return [
    signatureHelp(get),
    assetHints(() => get()?.values),
    Prec.highest(keymap.of([{ key: "Tab", run: acceptCompletion }])),
    keymap.of([{ key: "F12", run: (v) => jump(v), preventDefault: true }]),
    EditorView.domEventHandlers({
      mousedown(event, view) {
        if (!(event.metaKey || event.ctrlKey) || event.button !== 0) return false;
        const pos = view.posAtCoords({ x: event.clientX, y: event.clientY });
        if (pos === null || !jump(view, pos)) return false;
        event.preventDefault();
        return true;
      },
    }),
    hoverTooltip((view, pos) => {
      if (completionStatus(view.state)) return null;
      const symbols = get();
      const found = symbols && symbolAt(view.state, symbols, pos);
      if (!found || found.symbol.kind === "keyword") return null;
      const { symbol } = found;
      const at = symbol.declared ? definitionOf(view.state.doc.toString(), symbol.name, pos) : null;
      const line = at === null || at === found.from ? undefined : view.state.doc.lineAt(at).number;
      return {
        pos: found.from,
        end: found.to,
        above: true,
        create: () => ({ dom: infoDOM(symbol, line) }),
      };
    }),
  ];
}

/** Each option's kind icon, before its name. */
export const iconOption = {
  render: (completion: Completion) => {
    const { image } = completion as ValueCompletion;
    if (image) return thumbnail(image, "cm-sp-icon cm-sp-asset-icon");
    return iconFor((completion.type ?? "word") as SymbolKind);
  },
  position: 20,
};
