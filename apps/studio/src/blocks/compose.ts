import type { BinaryOp, Expr, SceneInfo, Stmt, Type } from "@sprocket/lang";
import { findBlock, types } from "@sprocket/lang";
import type { Completion } from "./completion.ts";
import { callCategory, type Category } from "./palette.ts";
import {
  exprBlock,
  HOLE,
  parseExtensionType,
  stmtBlock,
  value,
  type BlockState,
  type ConnectionState,
} from "./serialize.ts";
import { newId } from "../id";

export interface ComposeContext {
  scene: SceneInfo;
  scope: ReadonlySet<string>;
  classes: ReadonlySet<string>;
  entries: readonly Completion[];
  values: readonly Completion[];
  fits: "value" | "statement" | "any";
}

export interface Composite {
  block: BlockState;
  label: string;
  category: Category | "literal";
  newVariable?: string;
  /** Starts with a `let` that wasn't typed, for a name that isn't made yet. */
  adds?: boolean;
  filled: number;
  /** Some of what was filled in is an empty slot. */
  holes: boolean;
}

// `/ 60` or `== 2`: an operator with nothing before it yet.
const OPERATOR_FIRST = /^\s*(===?|!==?|<=|>=|<<|>>|&&|\|\||[=<>+*/%&|^])(?=\s*[^\s=/*])/;

export function compose(source: string, ctx: ComposeContext): Composite[] {
  const first = ctx.fits === "statement" ? undefined : OPERATOR_FIRST.exec(source)?.[1];
  if (first) source = `() ${first === "=" ? "==" : first}${source.trimStart().slice(first.length)}`;
  for (const repaired of withFirstQuote(source)) {
    const whole = composeSource(repaired, ctx).filter((c) => c.filled === 0);
    if (whole.length) return whole;
  }
  return composeSource(source, ctx);
}

const PROSE = /^[\w\s!?.,:;'’-]+$/;

/**
 * `print abc"` is missing its first quote: the source with one put in, at each word it could go
 * before. The longest text that reads as words comes first.
 */
export function withFirstQuote(source: string): string[] {
  const out: string[] = [];
  for (const { index: end } of source.matchAll(/["”'’]/g)) {
    // Right after a letter and with none after it, so it closes something.
    if (!/[\w!?.]/.test(source[end - 1] ?? "") || /\w/.test(source[end + 1] ?? "")) continue;
    const before = source.slice(0, end);
    if (inQuotes(before)) continue;
    const from = Math.max(...['"', "”", "'", "’"].map((q) => before.lastIndexOf(q))) + 1;
    for (const { index } of before.slice(from).matchAll(/(?<![\w])\w/g)) {
      const text = before.slice(from + index);
      if (PROSE.test(text))
        out.push(`${before.slice(0, from + index)}"${text}"${source.slice(end + 1)}`);
    }
  }
  // Quoting from the very start leaves no block to hold the text, so that's the last guess.
  return out.sort((a, b) => Number(a.startsWith('"')) - Number(b.startsWith('"')));
}

const QUOTES: Record<string, string> = { '"': '"', "'": "'", "“": "”", "‘": "’", "`": "`" };

export function inQuotes(source: string) {
  let close: string | undefined;
  for (const ch of source) {
    if (close) {
      if (ch === close) close = undefined;
    } else close = QUOTES[ch];
  }
  return close !== undefined;
}

function composeSource(source: string, ctx: ComposeContext): Composite[] {
  const tokenized = tokenize(source);
  // A lone word, number, or string is a search or a typed-in value, handled elsewhere.
  if (!tokenized || tokenized.tokens.length < 2) return [];
  return composeTokens(source, tokenized, ctx);
}

const isHat = (entry: Completion) =>
  entry.block !== undefined && entry.detail?.startsWith("event handler") === true;

// `when AddButton pressed count = count + 1`: a hat phrase, then the statement that goes inside.
function composeHats(source: string, tokens: Token[], ctx: ComposeContext): Composite[] {
  if (ctx.fits !== "any") return [];
  const hats = ctx.entries.filter((e) => isHat(e) && e.tier !== 3);
  if (hats.length === 0) return [];
  const inner: ComposeContext = {
    ...ctx,
    fits: "statement",
    entries: ctx.entries.filter((e) => !!e.block && !isHat(e) && isStatement(e.block)),
  };
  const out: Composite[] = [];
  for (let k = 1; k < tokens.length; k++) {
    const rest = tokenize(source.slice(tokens[k]!.start));
    if (!rest || rest.tokens.length === 0) continue;
    const bodies = composeTokens(source.slice(tokens[k]!.start), rest, inner).filter((c) =>
      isStatement(c.block),
    );
    if (bodies.length === 0) continue;
    for (const hat of hats) {
      for (const template of templatesOf(hat)) {
        const match = matchTemplate(template, tokens.slice(0, k), hat.block!, ctx);
        if (!match || match.fills.length > 0) continue;
        const head = source.slice(0, tokens[k]!.start).trim();
        for (const body of bodies)
          out.push({
            ...body,
            block: { ...match.block, next: { block: body.block } },
            label: `${head} ${body.label}`,
            category: hat.category,
          });
      }
    }
  }
  return out;
}

function composeTokens(
  source: string,
  tokenized: { tokens: Token[]; unclosed?: string },
  ctx: ComposeContext,
): Composite[] {
  const { tokens } = tokenized;
  const typed = source.trimEnd() + (tokenized.unclosed ?? "");
  const found: Composite[] = composeHats(source, tokens, ctx);

  for (const entry of ctx.entries) {
    if (!entry.block || entry.tier === 3) continue;
    for (const template of templatesOf(entry)) {
      const match = matchTemplate(template, tokens, entry.block, ctx);
      if (!match) continue;
      found.push({
        block: match.block,
        label: finish(typed, match.fills),
        category: entry.category,
        ...countOf(match.fills),
        ...newVariable(match.block),
      });
    }
  }

  const parsed = parseCode(tokens, ctx);
  if (parsed) {
    found.push({
      block: parsed.block,
      label: finish(parsed.relabel?.(typed) ?? typed, parsed.fills),
      category: parsed.category,
      ...countOf(parsed.fills),
      ...newVariable(parsed.block),
    });
  }

  const seen = new Set<string>();
  const whole = found.some((c) => c.filled === 0);
  return (
    found
      .sort((a, b) => a.filled - b.filled)
      // Code that's whole as typed isn't also the start of something longer.
      .filter((c) => !whole || !c.holes)
      .flatMap((c) => withUnknownNames(c, ctx))
      .filter((c) => {
        const key = c.label + (c.newVariable ?? "");
        return !seen.has(key) && seen.add(key);
      })
      .slice(0, 3)
  );
}

const HOLE_TEXT = "()";
const SLOT = /\(\)|<>|…/;

interface Fill {
  text: string;
  attached?: boolean;
}

const countOf = (fills: Fill[]) => ({
  filled: fills.length,
  holes: fills.some((fill) => fill.text === HOLE_TEXT),
});

const fillsOf = (texts: string[]): Fill[] => texts.map((text) => ({ text }));

function finish(typed: string, fills: Fill[]) {
  let label = typed;
  for (const fill of fills) {
    const joins = fill.attached || /^[)\]},.]/.test(fill.text) || /[([\s]$/.test(label);
    label += joins ? fill.text : ` ${fill.text}`;
  }
  return label;
}

function withUnknownNames(c: Composite, ctx: ComposeContext): Composite[] {
  const unknown = new Set<string>();
  const visit = (block: BlockState | undefined) => {
    if (!block) return;
    if (block.type === "sp_var" && !ctx.scope.has(String(block.fields?.NAME)))
      unknown.add(String(block.fields?.NAME));
    for (const input of Object.values(block.inputs ?? {})) visit(input.block);
    visit(block.next?.block);
  };
  visit(c.block);
  if (unknown.size === 0) return [c];

  const asText = (block: BlockState): BlockState => {
    if (block.type === "sp_var" && unknown.has(String(block.fields?.NAME)))
      return { type: "sp_text", fields: { TEXT: String(block.fields?.NAME) } };
    const inputs = Object.fromEntries(
      Object.entries(block.inputs ?? {}).map(([name, input]) => {
        if (!input.block) return [name, input];
        const replaced = asText(input.block);
        return [
          name,
          replaced.type === "sp_text" ? { shadow: replaced } : { ...input, block: replaced },
        ];
      }),
    );
    return {
      ...block,
      inputs,
      ...(block.next?.block && { next: { block: asText(block.next.block) } }),
    };
  };
  let label = c.label;
  for (const name of unknown)
    label = label.replace(new RegExp(`(?<![\\w"])${name}(?![\\w"])`, "g"), `"${name}"`);
  const text: Composite = { ...c, block: asText(c.block), label };
  if (ctx.fits === "value" || !isStatement(c.block) || unknown.size > 1) return [text];

  const [name] = unknown as Set<string> & [string];
  const made: Composite = {
    ...c,
    block: {
      type: "sp_let",
      fields: { NAME: name },
      inputs: { VALUE: { shadow: { type: HOLE } } },
      next: { block: c.block },
    },
    newVariable: name,
    adds: true,
  };
  return [text, made];
}

const VALUES = new Set([
  "sp_number",
  "sp_text",
  "sp_color",
  "sp_boolean",
  "sp_var",
  "sp_binary",
  "sp_unary",
  "sp_conditional",
  "sp_call",
  "sp_list",
  "sp_record",
  "sp_field",
  "sp_index",
  "sp_prop",
]);
function isStatement(block: BlockState) {
  const ext = parseExtensionType(block.type);
  if (ext) return findBlock(ext.extension, ext.block)?.block.kind !== "reporter";
  return !VALUES.has(block.type);
}

function newVariable(block: BlockState): Pick<Composite, "newVariable"> {
  return block.type === "sp_let" ? { newVariable: String(block.fields?.NAME ?? "") } : {};
}

type TemplatePart = { literal: Token } | { slot: string };

const templates = new WeakMap<Completion, TemplatePart[][]>();

function templatesOf(entry: Completion): TemplatePart[][] {
  const known = templates.get(entry);
  if (known) return known;
  const forms = entry.syntax ?? derivedSyntax(entry);
  const parsed = forms.flatMap((form) => {
    const parts = parseTemplate(form);
    return parts && parts.length > 0 ? [parts] : [];
  });
  templates.set(entry, parsed);
  return parsed;
}

function derivedSyntax(entry: Completion): string[] {
  if (!entry.block) return [];
  const empty = Object.entries(entry.block.inputs ?? {})
    .filter(([, input]) => !input.block)
    .map(([name]) => name);
  if (!SLOT.test(entry.label)) return empty.length === 0 ? [entry.label] : [];
  const pieces = entry.label.split(new RegExp(SLOT, "g"));
  if (pieces.length - 1 !== empty.length) return [];
  return [pieces.map((piece, i) => piece + (i < empty.length ? `{${empty[i]}}` : "")).join("")];
}

function parseTemplate(form: string): TemplatePart[] | null {
  const parts: TemplatePart[] = [];
  for (const piece of form.split(/(\{[A-Za-z_0-9]+\})/)) {
    const slot = /^\{(.+)\}$/.exec(piece);
    if (slot) {
      parts.push({ slot: slot[1]! });
      continue;
    }
    const tokenized = tokenize(piece);
    if (!tokenized) return null;
    for (const literal of tokenized.tokens) parts.push({ literal });
  }
  return parts;
}

interface Match {
  block: BlockState;
  fills: Fill[];
}

function matchTemplate(
  template: TemplatePart[],
  tokens: Token[],
  base: BlockState,
  ctx: ComposeContext,
): Match | null {
  const inputs: Record<string, ConnectionState> = {};
  const fields: Record<string, string> = {};
  const fills: Fill[] = [];
  let at = 0;
  for (let i = 0; i < template.length; i++) {
    const part = template[i]!;
    if (at >= tokens.length) {
      if ("literal" in part) fills.push({ text: part.literal.text });
      else if (!(part.slot in (base.fields ?? {}))) fills.push({ text: HOLE_TEXT });
      else return null;
      continue;
    }
    if ("literal" in part) {
      const token = tokens[at]!;
      if (sameWord(token, part.literal)) at++;
      else if (
        at === tokens.length - 1 &&
        token.kind === "word" &&
        part.literal.kind === "word" &&
        part.literal.text.toLowerCase().startsWith(token.text.toLowerCase())
      ) {
        fills.push({ text: part.literal.text.slice(token.text.length), attached: true });
        at++;
      } else return null;
      continue;
    }
    const next = template.slice(i + 1).find((p): p is { literal: Token } => "literal" in p);
    const end = slotEnd(tokens, at, next?.literal.text);
    // A template that starts with a slot (`() = ()`) must leave something for the rest,
    // or reading the slot would be this same search again.
    if (i === 0 && end === tokens.length) return null;
    const slice = tokens.slice(at, end);
    at = end;
    if (part.slot in (base.fields ?? {})) {
      if (slice.length !== 1 || slice[0]!.kind !== "word") return null;
      fields[part.slot] = slice[0]!.text;
      continue;
    }
    if (slice.length === 0) {
      inputs[part.slot] = { shadow: { type: HOLE } };
      continue;
    }
    const last = i === template.length - 1;
    const filled = readValue(slice, ctx) ?? (last ? proseText(slice) : null);
    if (!filled) return null;
    inputs[part.slot] = filled.input;
    fills.push(...filled.fills);
  }
  if (at < tokens.length) return null;
  const block = structuredClone(base);
  block.inputs = { ...block.inputs, ...inputs };
  block.fields = { ...block.fields, ...fields };
  return { block, fills };
}

function sameWord(token: Token, literal: Token) {
  if (token.kind === "word" && literal.kind === "word")
    return token.text.toLowerCase() === literal.text.toLowerCase();
  return token.text === literal.text;
}

function slotEnd(tokens: Token[], from: number, stop: string | undefined) {
  let depth = 0;
  for (let i = from; i < tokens.length; i++) {
    const text = tokens[i]!.text;
    if (depth === 0 && stop !== undefined && i > from) {
      if (text === stop) return i;
      const last = i === tokens.length - 1;
      if (last && tokens[i]!.kind === "word" && stop.startsWith(text) && text !== stop) return i;
    }
    if ("([{".includes(text)) depth++;
    else if (")]}".includes(text)) depth--;
  }
  return tokens.length;
}

// What ends a template and isn't code, like `Hello!`, is the text as typed.
function proseText(tokens: Token[]): { input: ConnectionState; fills: Fill[] } | null {
  if (!tokens.some((t) => t.kind === "word") || !tokens.some((t) => t.kind === "punct"))
    return null;
  if (
    tokens.some((t) => t.kind === "string" || (t.kind === "punct" && !/^[!?.,:;-]$/.test(t.text)))
  )
    return null;
  let text = "";
  let end = tokens[0]!.start;
  for (const token of tokens) {
    if (token.start > end) text += " ";
    text += token.text;
    end = token.start + token.text.length;
  }
  return { input: { shadow: { type: "sp_text", fields: { TEXT: text } } }, fills: [] };
}

function readValue(
  tokens: Token[],
  ctx: ComposeContext,
): { input: ConnectionState; fills: Fill[] } | null {
  let best: { input: ConnectionState; fills: Fill[] } | null = null;
  try {
    const parser = new Parser(tokens, ctx.scene, ctx.classes);
    const expr = parser.expr();
    if (parser.done()) best = { input: value(expr), fills: fillsOf(parser.filled) };
  } catch {}
  for (const entry of ctx.values) {
    if (!entry.block) continue;
    for (const template of templatesOf(entry)) {
      const match = matchTemplate(template, tokens, entry.block, ctx);
      if (match && (!best || match.fills.length < best.fills.length))
        best = { input: { shadow: { type: HOLE }, block: match.block }, fills: match.fills };
    }
  }
  return best;
}

function parseCode(
  tokens: Token[],
  ctx: ComposeContext,
): {
  block: BlockState;
  fills: Fill[];
  category: Category | "literal";
  relabel?: (typed: string) => string;
} | null {
  try {
    const parser = new Parser(tokens, ctx.scene, ctx.classes);
    const parsed = parser.statement();
    if (!parser.done()) return null;
    if (parsed.kind === "stmt" ? ctx.fits === "value" : ctx.fits === "statement") return null;
    if (parsed.kind === "stmt" && parsed.stmt.kind === "set" && !ctx.scope.has(parsed.stmt.name)) {
      if (parser.compound) return null;
      const { id: stmtId, name, value: initial } = parsed.stmt;
      // In a method or constructor, a field's name means the field.
      const field = ctx.entries.find((e) => e.key === `class:use:set:this.${name}`)?.block;
      if (field)
        return {
          block: { ...structuredClone(field), inputs: { ...field.inputs, VALUE: value(initial) } },
          fills: fillsOf(parser.filled),
          category: "variable",
          relabel: (typed) => `set this.${name} to ${afterName(typed)}`,
        };
      const made = stmt({ kind: "let", id: stmtId, name, value: initial });
      return {
        block: stmtBlock({ kind: "let", id: stmtId, name, value: initial }),
        fills: fillsOf(parser.filled),
        category: categoryOf(made),
        relabel: (typed) => `let ${name} = ${afterName(typed)}`,
      };
    }
    return {
      block: parsed.kind === "stmt" ? stmtBlock(parsed.stmt) : exprBlock(parsed.expr),
      fills: fillsOf(parser.filled),
      category: categoryOf(parsed),
    };
  } catch {
    return null;
  }
}

// What comes after `set name to` or `name =`.
function afterName(typed: string) {
  const match = /^\s*(?:set\s+(?:"[^"]*"?|\S+)\s+to\b|[^=]*=)\s*/i.exec(typed);
  return match ? typed.slice(match[0].length) : typed;
}

type Parsed = { kind: "stmt"; stmt: Stmt } | { kind: "expr"; expr: Expr };

function categoryOf(parsed: Parsed): Category {
  if (parsed.kind === "stmt") {
    const { stmt: s } = parsed;
    switch (s.kind) {
      case "let":
      case "set":
      case "setField":
        return "variable";
      case "setIndex":
        return "list";
      case "setProp":
      case "nodeCall":
        return "node";
      case "expr":
        return s.expr.kind === "call" ? callCategory(s.expr.name) : "operator";
      default:
        return "control";
    }
  }
  switch (parsed.expr.kind) {
    case "list":
    case "index":
      return "list";
    case "call":
      return callCategory(parsed.expr.name);
    case "prop":
      return "node";
    case "isA":
      return "control";
    case "var":
    case "field":
      return "variable";
    default:
      return "operator";
  }
}

interface Token {
  kind: "number" | "string" | "word" | "punct";
  text: string;
  start: number;
}

const PUNCT = [
  "===",
  "!==",
  "==",
  "!=",
  "<=",
  ">=",
  "&&",
  "||",
  "++",
  "<<",
  ">>",
  "+=",
  "-=",
  "--",
  ...Array.from("()[]{},.:;=<>+-*/%!&|^?"),
];

function tokenize(source: string): { tokens: Token[]; unclosed?: string } | null {
  const out: Token[] = [];
  let unclosed: string | undefined;
  let i = 0;
  while (i < source.length) {
    const ch = source[i]!;
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    const number = /^\d+(\.\d+)?|^\.\d+/.exec(source.slice(i));
    if (number) {
      out.push({ kind: "number", text: number[0], start: i });
      i += number[0].length;
      continue;
    }
    const word = /^[A-Za-z_$][\w$]*/.exec(source.slice(i));
    if (word) {
      out.push({ kind: "word", text: word[0], start: i });
      i += word[0].length;
      continue;
    }
    // Straight or curly quotes; an unclosed string runs to the end, as you're still typing it.
    const close = { '"': '"', "'": "'", "“": "”", "‘": "’", "`": "`" }[ch];
    if (close) {
      const end = source.indexOf(close, i + 1);
      out.push({
        kind: "string",
        text: source.slice(i + 1, end < 0 ? undefined : end),
        start: i,
      });
      if (end < 0) unclosed = close;
      i = end < 0 ? source.length : end + 1;
      continue;
    }
    const punct = PUNCT.find((p) => source.startsWith(p, i));
    if (!punct) return null;
    out.push({ kind: "punct", text: punct, start: i });
    i += punct.length;
  }
  return { tokens: out, ...(unclosed && { unclosed }) };
}

const BINARY: Record<string, { op: BinaryOp; prec: number }> = {
  "||": { op: "or", prec: 1 },
  or: { op: "or", prec: 1 },
  "&&": { op: "and", prec: 2 },
  and: { op: "and", prec: 2 },
  "|": { op: "|", prec: 3 },
  "^": { op: "^", prec: 4 },
  "&": { op: "&", prec: 5 },
  "==": { op: "==", prec: 6 },
  "===": { op: "==", prec: 6 },
  "!=": { op: "!=", prec: 6 },
  "!==": { op: "!=", prec: 6 },
  "<": { op: "<", prec: 7 },
  ">": { op: ">", prec: 7 },
  "<=": { op: "<=", prec: 7 },
  ">=": { op: ">=", prec: 7 },
  "<<": { op: "<<", prec: 8 },
  ">>": { op: ">>", prec: 8 },
  "+": { op: "+", prec: 9 },
  "-": { op: "-", prec: 9 },
  "*": { op: "*", prec: 10 },
  "/": { op: "/", prec: 10 },
  "%": { op: "%", prec: 10 },
};

const FUNCTION_ALIASES: Record<string, string> = {
  "console.log": "print",
  String: "toText",
  Number: "toNumber",
  Boolean: "toBoolean",
  "Math.round": "round",
  "Math.floor": "floor",
  "Math.abs": "mathAbs",
  "Math.min": "mathMin",
  "Math.max": "mathMax",
  "Math.sqrt": "mathSqrt",
  "Math.sin": "mathSin",
  "Math.cos": "mathCos",
  randomInt: "random",
  nextFrame: "nextFrame",
  isKeyDown: "keyDown",
  "urlParams.get": "linkValue",
  "urlParams.has": "hasUrlParam",
  "urlParams.set": "setUrlParam",
  "urlParams.delete": "deleteUrlParam",
  "urlParams.keys": "urlParamNames",
};
const PROPERTY_ALIASES: Record<string, string> = {
  "game.paused": "gamePaused",
  "subscenes.number": "subsceneNumber",
  "subscenes.count": "subsceneCount",
  "subscenes.name": "subsceneName",
};
const METHOD_ALIASES: Record<string, string> = {
  push: "push",
  includes: "contains",
  splice: "removeAt",
  indexOf: "indexOf",
  join: "joinItems",
  split: "splitText",
  toUpperCase: "upperCase",
  toLowerCase: "lowerCase",
  trim: "trimText",
  slice: "sliceText",
  replaceAll: "replaceText",
};

const id = () => newId();

class Parser {
  private at = 0;
  readonly filled: string[] = [];
  compound = false;

  constructor(
    private readonly tokens: Token[],
    private readonly scene: SceneInfo,
    private readonly classes: ReadonlySet<string>,
  ) {}

  done() {
    if (this.peek(";")) this.at++;
    return this.at === this.tokens.length;
  }

  private peek(text?: string, ahead = 0): Token | undefined {
    const token = this.tokens[this.at + ahead];
    return text === undefined || token?.text === text ? token : undefined;
  }

  private next(): Token {
    const token = this.tokens[this.at++];
    if (!token) throw new Error("ran out");
    return token;
  }

  private get ended() {
    return this.at >= this.tokens.length;
  }

  private expect(text: string) {
    if (this.ended) {
      this.filled.push(text);
      return;
    }
    if (this.next().text !== text) throw new Error(`expected ${text}`);
  }

  private word(): string {
    const token = this.next();
    if (token.kind !== "word") throw new Error("expected a name");
    return token.text;
  }

  statement(): Parsed {
    const first = this.peek();
    switch (first?.kind === "word" ? first.text : "") {
      case "return":
        this.at++;
        return stmt({
          kind: "return",
          id: id(),
          ...(this.at < this.tokens.length && !this.peek(";") && { value: this.expr() }),
        });
      case "let":
      case "const":
      case "var": {
        this.at++;
        const name = this.word();
        const type = this.peek(":") ? (this.at++, this.type()) : undefined;
        const value: Expr =
          this.ended || this.peek(";")
            ? { kind: "hole", id: id() }
            : (this.expect("="), this.expr());
        return stmt({ kind: "let", id: id(), name, ...(type && { type }), value });
      }
      case "if":
        this.at++;
        return stmt({
          kind: "if",
          id: id(),
          condition: this.expr(),
          thenBody: [],
          elseBody: [],
        });
      case "while": {
        this.at++;
        const condition = this.expr();
        // `while (true)` is how the code view writes forever.
        if (condition.kind === "boolean" && condition.value)
          return stmt({ kind: "forever", id: id(), body: [] });
        return stmt({ kind: "while", id: id(), condition, body: [] });
      }
      case "repeat":
        this.at++;
        return stmt({ kind: "repeat", id: id(), times: this.expr(), body: [] });
      case "forever":
        this.at++;
        return stmt({ kind: "forever", id: id(), body: [] });
      case "break":
      case "continue":
        return stmt({ kind: this.word() as "break" | "continue", id: id() });
      case "set": {
        // Scratch's spelling, `set score to 1`; a quoted name is still a name.
        if (this.peek(undefined, 1)?.kind === "string" || this.peek("to", 2)) {
          this.at++;
          const token = this.next();
          if (token.kind !== "word" && token.kind !== "string") throw new Error("expected a name");
          this.expect("to");
          return stmt({ kind: "set", id: id(), name: token.text, value: this.expr() });
        }
        break;
      }
      case "for": {
        this.at++;
        const paren = this.peek("(") ? (this.at++, true) : false;
        if (["const", "let"].includes(this.peek()?.text ?? "")) this.at++;
        const item = this.word();
        if (this.word() !== "of") throw new Error("expected of");
        const list = this.expr();
        if (paren) this.expect(")");
        return stmt({ kind: "forEach", id: id(), item, list, body: [] });
      }
    }

    const target = this.expr();
    const compound = this.peek("+=") ?? this.peek("-=");
    const step = this.peek("++") ?? this.peek("--");
    if (!this.peek("=") && !compound && !step) {
      return target.kind === "call"
        ? stmt({ kind: "expr", id: id(), expr: target })
        : { kind: "expr", expr: target };
    }
    this.at++;
    let value: Expr;
    if (compound || step) {
      // `x += 1` is `set x to x + 1`.
      this.compound = true;
      const op = (compound ?? step)!.text[0] === "+" ? "+" : "-";
      const amount: Expr = step ? { kind: "number", id: id(), value: 1 } : this.expr();
      value = { kind: "binary", id: id(), op, left: reid(target), right: amount };
    } else {
      value = this.expr();
    }
    switch (target.kind) {
      case "var":
        return stmt({ kind: "set", id: id(), name: target.name, value });
      case "prop":
        return stmt({ kind: "setProp", id: id(), node: target.node, name: target.name, value });
      case "field":
        return stmt({
          kind: "setField",
          id: id(),
          target: target.target,
          name: target.name,
          value,
        });
      case "index":
        return stmt({
          kind: "setIndex",
          id: id(),
          target: target.target,
          index: target.index,
          value,
        });
      default:
        throw new Error("can't assign to that");
    }
  }

  private type(): Type {
    const name = this.word();
    let type: Type =
      name === "number"
        ? types.number
        : name === "string" || name === "text"
          ? types.text
          : name === "boolean"
            ? types.boolean
            : types.record(name);
    while (this.peek("[") && this.peek("]", 1)) {
      this.at += 2;
      type = types.list(type);
    }
    return type;
  }

  expr(minPrec = 0): Expr {
    const left = this.binary(minPrec);
    if (minPrec > 0 || !this.peek("?")) return left;
    this.at++;
    const then = this.expr();
    this.expect(":");
    // oxlint-disable-next-line unicorn/no-thenable -- `then` is the tree's branch field, never awaited
    return { kind: "conditional", id: id(), condition: left, then, otherwise: this.expr() };
  }

  private binary(minPrec: number): Expr {
    let left = this.unary();
    for (;;) {
      const token = this.peek();
      const binary = token && BINARY[token.text];
      if (!binary || binary.prec <= minPrec) return left;
      this.at++;
      const right = this.expr(binary.prec);
      left = { kind: "binary", id: id(), op: binary.op, left, right };
    }
  }

  private unary(): Expr {
    if (this.peek("!") || this.peek("not")) {
      this.at++;
      return { kind: "unary", id: id(), op: "not", operand: this.unary() };
    }
    if (this.peek("-")) {
      this.at++;
      const operand = this.unary();
      // -3 is a number, not "negate 3".
      if (operand.kind === "number") return { ...operand, value: -operand.value };
      return { kind: "unary", id: id(), op: "negate", operand };
    }
    // The code view writes `await` before the calls that take time; their blocks don't.
    if (this.peek("await") && this.tokens[this.at + 1]?.kind === "word") this.at++;
    return this.postfix(this.primary());
  }

  private primary(): Expr {
    if (this.ended) {
      this.filled.push(HOLE_TEXT);
      return { kind: "hole", id: id() };
    }
    const token = this.next();
    if (token.kind === "number") return { kind: "number", id: id(), value: Number(token.text) };
    if (token.kind === "string") return { kind: "text", id: id(), value: token.text };
    if (token.text === "(") {
      if (this.peek(")")) {
        this.at++;
        return { kind: "hole", id: id() };
      }
      const inner = this.expr();
      this.expect(")");
      return inner;
    }
    if (token.text === "[") {
      const items: Expr[] = [];
      this.items("]", items);
      this.expect("]");
      return { kind: "list", id: id(), elementType: elementType(items), items };
    }
    if (token.kind === "word" && token.text === "new") {
      const name = this.word();
      if (!this.classes.has(name)) throw new Error(`no class ${name}`);
      const args: Expr[] = [];
      if (this.peek("(")) {
        this.at++;
        this.items(")", args);
        this.expect(")");
      }
      return { kind: "new", id: id(), name, args };
    }
    if (token.kind === "word" && token.text === "this") return { kind: "this", id: id() };
    if (token.kind === "word") {
      if (token.text === "true" || token.text === "false")
        return { kind: "boolean", id: id(), value: token.text === "true" };
      return { kind: "var", id: id(), name: token.text };
    }
    throw new Error(`unexpected ${token.text}`);
  }

  private postfix(expr: Expr): Expr {
    for (;;) {
      if (this.peek(".")) {
        this.at++;
        const name = this.word();
        if (this.peek("(")) {
          expr = this.call(expr, name);
        } else if (expr.kind === "prop" && this.isPart(expr.node, expr.name, name)) {
          expr = { ...expr, name: `${expr.name}.${name}` };
        } else if (expr.kind === "var" && this.nodeNamed(expr.name)) {
          expr = { kind: "prop", id: id(), node: this.nodeNamed(expr.name)!, name };
        } else if (expr.kind === "var" && PROPERTY_ALIASES[`${expr.name}.${name}`]) {
          const call = PROPERTY_ALIASES[`${expr.name}.${name}`]!;
          expr = { kind: "call", id: id(), name: call, args: [] };
        } else if (name === "length") {
          expr = { kind: "call", id: id(), name: "length", args: [expr] };
        } else {
          expr = { kind: "field", id: id(), target: expr, name };
        }
      } else if (this.peek("[")) {
        this.at++;
        const index = this.expr();
        this.expect("]");
        expr = { kind: "index", id: id(), target: expr, index };
      } else if (this.peek("(") && expr.kind === "var") {
        expr = this.call(null, expr.name);
      } else {
        return expr;
      }
    }
  }

  private nodeNamed(name: string) {
    if (this.scene.nodes[name]) return name;
    const lower = name.toLowerCase();
    return Object.keys(this.scene.nodes).find((n) => n.toLowerCase() === lower);
  }

  // `Hero.collider.width` is one prop, unlike `Hero.position.x`, a part of a vector.
  private isPart(node: string, prop: string, part: string) {
    const props = this.scene.nodes[node]?.props;
    return !!props && !(prop in props) && `${prop}.${part}` in props;
  }

  private items(close: string, into: Expr[]) {
    if (this.peek(close) || this.ended) return;
    do into.push(this.expr());
    while (this.peek(",") && ++this.at);
  }

  private call(target: Expr | null, name: string): Expr {
    this.expect("(");
    const args: Expr[] = [];
    this.items(")", args);
    this.expect(")");
    if (!target) return { kind: "call", id: id(), name: FUNCTION_ALIASES[name] ?? name, args };
    const dotted = target.kind === "var" ? FUNCTION_ALIASES[`${target.name}.${name}`] : undefined;
    if (dotted) return { kind: "call", id: id(), name: dotted, args };
    const method = METHOD_ALIASES[name];
    if (!method) throw new Error(`no method ${name}`);
    // splice(i, 1) is how the code view removes one item.
    const rest = method === "removeAt" ? args.slice(0, 1) : args;
    return { kind: "call", id: id(), name: method, args: [target, ...rest] };
  }
}

function reid(expr: Expr): Expr {
  return JSON.parse(JSON.stringify(expr), (key, v) => (key === "id" ? id() : v));
}

function stmt(s: Stmt): Parsed {
  return { kind: "stmt", stmt: s };
}

function elementType(items: Expr[]): Type {
  const first = items[0];
  switch (first?.kind) {
    case "text":
      return types.text;
    case "boolean":
      return types.boolean;
    case "list":
      return types.list(first.elementType);
    default:
      return types.number;
  }
}
