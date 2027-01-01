export class SyntaxProblem extends Error {
  constructor(
    message: string,
    readonly from: number,
    readonly to: number,
  ) {
    super(message);
  }
}

interface Span {
  from: number;
  to: number;
}

export type TypeNode = Span &
  (
    | { kind: "name"; name: string; args: TypeNode[] }
    | { kind: "array"; element: TypeNode }
    | { kind: "union"; options: TypeNode[] }
  );

export type SExpr = Span &
  (
    | { kind: "num"; value: number }
    | { kind: "str"; value: string }
    | { kind: "bool"; value: boolean }
    | { kind: "null" }
    | { kind: "ident"; name: string }
    | { kind: "this" }
    | { kind: "super" }
    | { kind: "hole" }
    | { kind: "member"; object: SExpr; name: string; nameFrom: number }
    | { kind: "index"; object: SExpr; index: SExpr }
    | { kind: "call"; callee: SExpr; args: SExpr[]; typeArgs: TypeNode[] }
    | { kind: "new"; callee: SExpr; args: SExpr[] }
    | { kind: "arrow"; params: SParam[]; async: boolean; body: SStmt[] | SExpr }
    | { kind: "object"; props: { key: string; value: SExpr; from: number }[] }
    | { kind: "array"; items: SExpr[] }
    | { kind: "unary"; op: "!" | "-" | "+" | "typeof"; operand: SExpr }
    | { kind: "await"; operand: SExpr }
    | { kind: "binary"; op: string; left: SExpr; right: SExpr }
    | { kind: "cond"; condition: SExpr; then: SExpr; otherwise: SExpr }
    | { kind: "assign"; op: string; target: SExpr; value: SExpr }
    | { kind: "update"; op: "++" | "--"; target: SExpr }
  );

export interface SParam extends Span {
  name: string;
  type?: TypeNode;
  default?: SExpr;
}

export type SStmt = Span &
  (
    | { kind: "import"; module: string }
    | { kind: "type"; name: string; fields: { name: string; type: TypeNode; from: number }[] }
    | { kind: "class"; decl: SClass }
    | { kind: "function"; decl: SFunction }
    | { kind: "var"; decl: "let" | "const"; name: string; type?: TypeNode; init?: SExpr }
    | { kind: "if"; condition: SExpr; then: SStmt[]; otherwise?: SStmt[]; elseIf: boolean }
    | { kind: "while"; condition: SExpr; body: SStmt[] }
    | { kind: "for"; init?: SStmt; test?: SExpr; update?: SExpr; body: SStmt[] }
    | { kind: "forOf"; name: string; iterable: SExpr; body: SStmt[] }
    | { kind: "return"; value?: SExpr }
    | { kind: "break" | "continue" }
    | { kind: "expr"; expr: SExpr }
    | { kind: "comment"; text: string; doc: boolean; block: boolean }
  );

export interface SFunction extends Span {
  name: string;
  async: boolean;
  params: SParam[];
  returns?: TypeNode;
  body: SStmt[];
  /** Comments between its decorators and its head. */
  comments: SStmt[];
}

export interface SMember extends Span {
  kind: "field" | "method" | "constructor";
  access?: "public" | "private" | "protected";
  static: boolean;
  readonly: boolean;
  abstract: boolean;
  decorators: SExpr[];
  name: string;
  type?: TypeNode;
  init?: SExpr;
  fn?: SFunction;
  /** Comments above it. */
  comments: SStmt[];
}

export interface SClass extends Span {
  name: string;
  extends?: string;
  abstract: boolean;
  exported: boolean;
  isDefault: boolean;
  members: SMember[];
  /** Comments after the last member. */
  trailing: SStmt[];
}

type TokenKind = "ident" | "num" | "str" | "punct" | "hole" | "eof";

interface Token extends Span {
  kind: TokenKind;
  value: string;
  /** A line break comes before it. */
  newline: boolean;
}

interface Comment extends Span {
  text: string;
  doc: boolean;
  /** Written as `/* … *\/`, not `//`. */
  block: boolean;
  used: boolean;
}

const PUNCTUATORS = [
  ">>>=",
  "===",
  "!==",
  "**=",
  "<<=",
  ">>=",
  ">>>",
  "...",
  "&&=",
  "||=",
  "??=",
  "=>",
  "==",
  "!=",
  "<=",
  ">=",
  "&&",
  "||",
  "??",
  "?.",
  "++",
  "--",
  "+=",
  "-=",
  "*=",
  "/=",
  "%=",
  "&=",
  "|=",
  "^=",
  "<<",
  ">>",
  "**",
  ..."{}()[];,.<>+-*/%&|^!~?:=@".split(""),
];

const ESCAPES: Record<string, string> = {
  n: "\n",
  t: "\t",
  r: "\r",
  b: "\b",
  f: "\f",
  v: "\v",
  "0": "\0",
};

/** Where the text's comments are. */
export const commentsIn = (text: string): { from: number; to: number }[] => tokenize(text).comments;

function tokenize(text: string): { tokens: Token[]; comments: Comment[] } {
  const tokens: Token[] = [];
  const comments: Comment[] = [];
  let at = 0;
  let newline = true;
  const push = (kind: TokenKind, value: string, from: number) => {
    tokens.push({ kind, value, from, to: at, newline });
    newline = false;
  };
  while (at < text.length) {
    const ch = text[at]!;
    if (ch === "\n") {
      newline = true;
      at++;
      continue;
    }
    if (/\s/.test(ch)) {
      at++;
      continue;
    }
    const from = at;
    if (text.startsWith("//", at)) {
      const end = text.indexOf("\n", at);
      at = end < 0 ? text.length : end;
      const body = text.slice(from + 2, at);
      comments.push({
        from,
        to: at,
        text: body.startsWith(" ") ? body.slice(1) : body,
        doc: false,
        block: false,
        used: false,
      });
      continue;
    }
    if (text.startsWith("/*", at)) {
      const end = text.indexOf("*/", at + 2);
      if (end < 0) throw new SyntaxProblem("This comment never ends: add `*/`.", from, text.length);
      at = end + 2;
      const inner = text.slice(from + 2, end);
      if (inner.trim() === "empty") {
        push("hole", "", from);
        continue;
      }
      if (inner.startsWith("*")) {
        const lines = inner
          .slice(1)
          .split("\n")
          .map((line) => line.replace(/^\s*\* ?/, "").trimEnd());
        if (lines[0]?.trim() === "") lines.shift();
        if (lines.at(-1)?.trim() === "") lines.pop();
        const textOf = lines.length === 1 ? lines[0]!.trim() : lines.join("\n");
        comments.push({ from, to: at, text: textOf, doc: true, block: true, used: false });
        continue;
      }
      const lines = inner.trim().split("\n");
      const starred = lines.length > 1 && lines.slice(1).every((line) => /^\s*\*/.test(line));
      const plain = starred ? lines.map((line) => line.replace(/^\s*\* ?/, "").trimEnd()) : lines;
      comments.push({
        from,
        to: at,
        text: inner.trim().startsWith("* ") && !starred ? inner.trim().slice(2) : plain.join("\n"),
        doc: false,
        block: true,
        used: false,
      });
      continue;
    }
    if (/[A-Za-z_$]/.test(ch)) {
      while (at < text.length && /[A-Za-z0-9_$]/.test(text[at]!)) at++;
      push("ident", text.slice(from, at), from);
      continue;
    }
    if (/[0-9]/.test(ch) || (ch === "." && /[0-9]/.test(text[at + 1] ?? ""))) {
      const match = /^(0[xX][0-9a-fA-F_]+|0[bB][01_]+|(\d[\d_]*)?\.?\d[\d_]*([eE][+-]?\d+)?)/.exec(
        text.slice(at),
      )!;
      at += match[0].length;
      push("num", match[0].replaceAll("_", ""), from);
      continue;
    }
    if (ch === '"' || ch === "'") {
      at++;
      let value = "";
      while (text[at] !== ch) {
        if (at >= text.length || text[at] === "\n")
          throw new SyntaxProblem(`This text never ends: add a closing ${ch}.`, from, at);
        if (text[at] === "\\") {
          const next = text[at + 1] ?? "";
          if (next === "u") {
            const braced = /^\{([0-9a-fA-F]+)\}/.exec(text.slice(at + 2));
            const hex = braced ? braced[1]! : text.slice(at + 2, at + 6);
            value += String.fromCodePoint(parseInt(hex, 16));
            at += braced ? braced[0].length + 2 : 6;
          } else if (next === "x") {
            value += String.fromCharCode(parseInt(text.slice(at + 2, at + 4), 16));
            at += 4;
          } else if (next === "\n") {
            at += 2;
          } else {
            value += ESCAPES[next] ?? next;
            at += 2;
          }
          continue;
        }
        value += text[at];
        at++;
      }
      at++;
      push("str", value, from);
      continue;
    }
    if (ch === "`")
      throw new SyntaxProblem(
        "Sprocket doesn't support template strings yet: join text with `+`.",
        from,
        from + 1,
      );
    const punct = PUNCTUATORS.find((p) => text.startsWith(p, at));
    if (!punct) throw new SyntaxProblem(`Sprocket can't read \`${ch}\` here.`, from, from + 1);
    at += punct.length;
    push("punct", punct, from);
  }
  tokens.push({ kind: "eof", value: "", from: text.length, to: text.length, newline: true });
  return { tokens, comments };
}

const BINARY_PREC: Record<string, number> = {
  "??": 1,
  "||": 2,
  "&&": 3,
  "|": 4,
  "^": 5,
  "&": 6,
  "==": 7,
  "!=": 7,
  "===": 7,
  "!==": 7,
  "<": 8,
  ">": 8,
  "<=": 8,
  ">=": 8,
  instanceof: 8,
  in: 8,
  "<<": 9,
  ">>": 9,
  ">>>": 9,
  "+": 10,
  "-": 10,
  "*": 11,
  "/": 11,
  "%": 11,
  "**": 12,
};

const ASSIGN = new Set(["=", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^=", "<<=", ">>=", "**="]);

const UNSUPPORTED: Record<string, string> = {
  enum: "`enum`",
  interface: "`interface`",
  switch: "`switch`",
  do: "`do … while`",
  try: "`try`",
  throw: "`throw`",
  var: "`var`",
  namespace: "`namespace`",
  yield: "`yield`",
  delete: "`delete`",
  void: "`void`",
};

class Parser {
  private at = 0;
  private readonly tokens: Token[];
  private readonly comments: Comment[];

  constructor(readonly text: string) {
    ({ tokens: this.tokens, comments: this.comments } = tokenize(text));
  }

  private get token() {
    return this.tokens[this.at]!;
  }

  private peek(offset = 1) {
    return this.tokens[Math.min(this.at + offset, this.tokens.length - 1)]!;
  }

  private get lastEnd() {
    return this.at > 0 ? this.tokens[this.at - 1]!.to : 0;
  }

  private is(value: string, token = this.token) {
    return (token.kind === "punct" || token.kind === "ident") && token.value === value;
  }

  private eat(value: string) {
    if (!this.is(value)) return false;
    this.at++;
    return true;
  }

  private fail(message: string, token = this.token): never {
    throw new SyntaxProblem(message, token.from, Math.max(token.to, token.from + 1));
  }

  private describe(token = this.token) {
    if (token.kind === "eof") return "the end";
    if (token.kind === "str") return "text";
    return `\`${token.value}\``;
  }

  private expect(value: string, what = `\`${value}\``) {
    if (!this.eat(value)) this.fail(`Expected ${what} here, not ${this.describe()}.`);
  }

  private ident(what = "a name"): Token {
    const token = this.token;
    if (token.kind !== "ident") this.fail(`Expected ${what} here, not ${this.describe()}.`);
    this.at++;
    return token;
  }

  private endStatement() {
    if (this.eat(";")) return;
    if (this.token.newline || this.is("}") || this.token.kind === "eof") return;
    this.fail(`Expected \`;\` or a new line here, not ${this.describe()}.`);
  }

  private commentsBefore(position: number): SStmt[] {
    const found: SStmt[] = [];
    for (const comment of this.comments) {
      if (comment.used || comment.to > position) continue;
      comment.used = true;
      found.push({
        kind: "comment",
        text: comment.text,
        doc: comment.doc,
        block: comment.block,
        from: comment.from,
        to: comment.to,
      });
    }
    return found;
  }

  program(): SStmt[] {
    const body = this.statements(true);
    if (this.token.kind !== "eof") this.fail(`Sprocket can't read ${this.describe()} here.`);
    const stray = this.comments.find((c) => !c.used);
    if (stray)
      throw new SyntaxProblem(
        "Put comments on their own line, above the code they're about.",
        stray.from,
        stray.to,
      );
    return body;
  }

  private statements(top = false): SStmt[] {
    const body: SStmt[] = [];
    while (this.token.kind !== "eof" && !this.is("}")) {
      body.push(...this.commentsBefore(this.token.from));
      if (this.eat(";")) continue;
      body.push(this.statement(top));
    }
    body.push(...this.commentsBefore(this.token.from));
    return body;
  }

  private block(): SStmt[] {
    this.expect("{");
    const body = this.statements();
    this.expect("}", "`}` to close this block");
    return body;
  }

  private statement(top: boolean): SStmt {
    const token = this.token;
    const from = token.from;
    const done = <T extends object>(node: T) => ({ ...node, from, to: this.lastEnd });
    if (token.kind === "ident") {
      const word = token.value;
      if (UNSUPPORTED[word] && !this.is(".", this.peek()) && !this.is("(", this.peek()))
        this.fail(`Sprocket doesn't support ${UNSUPPORTED[word]} yet.`);
      if (word === "import") {
        this.at++;
        if (this.eat("{")) {
          while (!this.is("}")) {
            this.eat("type");
            this.ident();
            if (this.eat("as")) this.ident();
            if (!this.eat(",")) break;
          }
          this.expect("}");
        } else if (this.eat("*")) {
          this.expect("as");
          this.ident();
        } else if (this.token.kind === "ident") {
          this.ident();
        }
        if (this.token.kind !== "str") this.expect("from");
        const source = this.token;
        if (source.kind !== "str") this.fail("Expected where to import from, in quotes.");
        const module = source.value;
        this.at++;
        this.endStatement();
        return done({ kind: "import" as const, module });
      }
      if (word === "type" && this.peek().kind === "ident") {
        if (!top) this.fail("Declare record types at the top of the script.");
        this.at++;
        const name = this.ident("the type's name").value;
        this.expect("=");
        this.expect("{", "`{` and the record's fields");
        const fields: { name: string; type: TypeNode; from: number }[] = [];
        while (!this.is("}")) {
          const field = this.ident("a field name");
          if (this.is("?")) this.fail("Sprocket doesn't support optional fields yet.");
          this.expect(":");
          fields.push({ name: field.value, type: this.type(), from: field.from });
          if (!this.eat(";") && !this.eat(",") && !this.token.newline) break;
        }
        this.expect("}");
        this.endStatement();
        return done({ kind: "type" as const, name, fields });
      }
      if (word === "export" || word === "class" || word === "abstract") {
        if (!top) this.fail("Declare classes at the top of the script.");
        const exported = this.eat("export");
        const isDefault = exported && this.eat("default");
        if (this.is("function") || this.is("async")) return this.functionStatement(from);
        const isAbstract = this.eat("abstract");
        if (isAbstract && isDefault) this.fail("A script's class can't be `abstract`.");
        if (!this.is("class")) this.fail("Sprocket can only export a class here.");
        return done({
          kind: "class" as const,
          decl: this.classDecl(from, { exported, isDefault, abstract: isAbstract }),
        });
      }
      if (word === "function" || (word === "async" && this.is("function", this.peek()))) {
        if (!top) this.fail("Declare functions at the top of the script.");
        return this.functionStatement(from);
      }
      if (word === "let" || word === "const") {
        const node = this.varDecl();
        this.endStatement();
        return { ...node, from, to: this.lastEnd };
      }
      if (word === "if") {
        this.at++;
        this.expect("(");
        const condition = this.expression();
        this.expect(")");
        const then = this.body();
        let otherwise: SStmt[] | undefined;
        let elseIf = false;
        if (this.is("else")) {
          // Comments just before `} else` belong to what follows.
          this.at++;
          if (this.is("if")) {
            elseIf = true;
            otherwise = [this.statement(false)];
          } else otherwise = this.body();
        }
        // oxlint-disable-next-line unicorn/no-thenable -- `then` is the tree's branch field, never awaited
        return done({ kind: "if" as const, condition, then, otherwise, elseIf });
      }
      if (word === "while") {
        this.at++;
        this.expect("(");
        const condition = this.expression();
        this.expect(")");
        return done({ kind: "while" as const, condition, body: this.body() });
      }
      if (word === "for") {
        this.at++;
        this.expect("(");
        if ((this.is("const") || this.is("let")) && this.is("of", this.peek(2))) {
          this.at++;
          const name = this.ident("the item's name").value;
          this.expect("of");
          const iterable = this.expression();
          this.expect(")");
          return done({ kind: "forOf" as const, name, iterable, body: this.body() });
        }
        if ((this.is("const") || this.is("let")) && this.is("in", this.peek(2)))
          this.fail("Sprocket doesn't support `for … in` yet: use `for … of`.");
        const initFrom = this.token.from;
        const init = this.is(";")
          ? undefined
          : this.is("let") || this.is("const")
            ? { ...this.varDecl(), from: initFrom, to: this.lastEnd }
            : this.exprStatement();
        this.expect(";");
        const test = this.is(";") ? undefined : this.expression();
        this.expect(";");
        const update = this.is(")") ? undefined : this.expression();
        this.expect(")");
        return done({ kind: "for" as const, init, test, update, body: this.body() });
      }
      if (word === "break" || word === "continue") {
        this.at++;
        if (this.token.kind === "ident" && !this.token.newline)
          this.fail(`Sprocket doesn't support labels: \`${word}\` works on the nearest loop.`);
        this.endStatement();
        return done({ kind: word as "break" | "continue" });
      }
      if (word === "return") {
        this.at++;
        const value =
          this.is(";") || this.is("}") || this.token.newline || this.token.kind === "eof"
            ? undefined
            : this.expression();
        this.endStatement();
        return done({ kind: "return" as const, value });
      }
    }
    if (this.is("{")) this.fail("Sprocket doesn't support a block on its own yet.");
    const node = this.exprStatement();
    this.endStatement();
    return { ...node, from, to: this.lastEnd };
  }

  private exprStatement(): SStmt {
    const from = this.token.from;
    return { kind: "expr", expr: this.expression(), from, to: this.lastEnd };
  }

  private body(): SStmt[] {
    if (this.is("{")) return this.block();
    if (this.token.kind === "eof") this.fail("The code ends early: something's missing here.");
    return [this.statement(false)];
  }

  private varDecl(): SStmt {
    const decl = this.token.value as "let" | "const";
    const from = this.token.from;
    this.at++;
    if (this.is("{") || this.is("["))
      this.fail("Sprocket doesn't support destructuring yet: one name per `let`.");
    const name = this.ident("a variable name").value;
    const type = this.eat(":") ? this.type() : undefined;
    const init = this.eat("=") ? this.expression() : undefined;
    if (this.is(",")) this.fail("Declare one variable per line.");
    return { kind: "var", decl, name, type, init, from, to: this.lastEnd };
  }

  private functionStatement(from: number): SStmt {
    const isAsync = this.eat("async");
    this.expect("function");
    if (this.is("*")) this.fail("Sprocket doesn't support generators yet.");
    const name = this.ident("the function's name").value;
    const decl = this.functionRest(from, name, isAsync, []);
    return { kind: "function", decl, from, to: this.lastEnd };
  }

  private functionRest(
    from: number,
    name: string,
    isAsync: boolean,
    comments: SStmt[],
    isAbstract = false,
  ): SFunction {
    if (this.is("<")) this.fail("Sprocket doesn't support generic functions yet.");
    const params = this.params();
    const returns = this.eat(":") ? this.type() : undefined;
    if (isAbstract && this.is("{")) this.fail("An `abstract` method has no code: end it with `;`.");
    const body = isAbstract ? [] : this.body();
    if (isAbstract) this.endStatement();
    return { name, async: isAsync, params, returns, body, comments, from, to: this.lastEnd };
  }

  private params(): SParam[] {
    this.expect("(");
    const params: SParam[] = [];
    while (!this.is(")")) {
      if (this.is("...")) this.fail("Sprocket doesn't support `...` inputs yet: take a list.");
      const name = this.ident("an input's name");
      if (this.is("?"))
        this.fail("Sprocket writes an optional input with a default: `x: number = 0`.");
      const type = this.eat(":") ? this.type() : undefined;
      const value = this.eat("=") ? this.assignment() : undefined;
      params.push({ name: name.value, type, default: value, from: name.from, to: this.lastEnd });
      if (!this.eat(",")) break;
    }
    this.expect(")");
    return params;
  }

  private classDecl(
    from: number,
    kind: Pick<SClass, "exported" | "isDefault" | "abstract">,
  ): SClass {
    this.expect("class");
    const name = this.ident("the class's name").value;
    if (this.is("<")) this.fail("Sprocket doesn't support generic classes yet.");
    const parent = this.eat("extends") ? this.ident("the parent class").value : undefined;
    if (this.is("implements")) this.fail("Sprocket doesn't support `implements` yet.");
    this.expect("{");
    const members: SMember[] = [];
    for (;;) {
      const above = this.commentsBefore(this.token.from);
      if (this.eat(";")) continue;
      if (this.is("}") || this.token.kind === "eof") {
        this.expect("}", "`}` to close the class");
        return {
          name,
          extends: parent,
          ...kind,
          members,
          trailing: above,
          from,
          to: this.lastEnd,
        };
      }
      members.push(this.member(above));
    }
  }

  private member(comments: SStmt[]): SMember {
    const from = this.token.from;
    const decorators: SExpr[] = [];
    while (this.eat("@")) decorators.push(this.postfix());
    const between = this.commentsBefore(this.token.from);
    let access: SMember["access"];
    let isStatic = false;
    let isReadonly = false;
    let isAbstract = false;
    let isAsync = false;
    for (;;) {
      const next = this.peek();
      const isName =
        this.is("(", next) || this.is(":", next) || this.is("=", next) || this.is(";", next);
      if (isName) break;
      const word =
        this.token.kind === "ident" || this.token.kind === "punct" ? this.token.value : "";
      if (word === "public" || word === "private" || word === "protected") {
        access = word;
        this.at++;
      } else if (this.is("static")) {
        isStatic = true;
        this.at++;
      } else if (this.is("async")) {
        isAsync = true;
        this.at++;
      } else if (this.is("readonly")) {
        isReadonly = true;
        this.at++;
      } else if (this.is("abstract")) {
        isAbstract = true;
        this.at++;
      } else if (this.is("get") || this.is("set")) {
        this.fail("Sprocket doesn't support getters and setters yet.");
      } else break;
    }
    if (this.token.value === "#") this.fail("Sprocket writes private members with `private`.");
    const nameToken = this.ident("a field or method name");
    const name = nameToken.value;
    const base = {
      access,
      static: isStatic,
      readonly: isReadonly,
      abstract: isAbstract,
      decorators,
      name,
      comments: [...comments, ...between],
    };
    if (this.is("(")) {
      if (isReadonly) this.fail("Only a field can be `readonly`.", nameToken);
      const fn = this.functionRest(nameToken.from, name, isAsync, between, isAbstract);
      const kind = name === "constructor" ? "constructor" : "method";
      return { ...base, kind, fn, from, to: this.lastEnd };
    }
    if (isAbstract) this.fail("Sprocket doesn't support `abstract` fields yet.", nameToken);
    if (this.is("?") || this.is("!"))
      this.fail("Sprocket doesn't support `?` or `!` on fields yet.");
    const type = this.eat(":") ? this.type() : undefined;
    const init = this.eat("=") ? this.expression() : undefined;
    this.endStatement();
    return { ...base, kind: "field", type, init, from, to: this.lastEnd };
  }

  type(): TypeNode {
    const from = this.token.from;
    this.eat("|");
    const options = [this.arrayType()];
    while (this.eat("|")) options.push(this.arrayType());
    return options.length === 1 ? options[0]! : { kind: "union", options, from, to: this.lastEnd };
  }

  private arrayType(): TypeNode {
    const from = this.token.from;
    let type: TypeNode;
    if (this.eat("(")) {
      type = this.type();
      this.expect(")");
    } else if (this.is("{")) {
      this.fail("Name this shape with `type Name = { … }` and use the name.");
    } else if (this.token.kind === "str" || this.token.kind === "num") {
      this.fail("Sprocket doesn't support literal types yet.");
    } else {
      const name = this.ident("a type").value;
      const args: TypeNode[] = [];
      if (this.eat("<")) {
        do args.push(this.type());
        while (this.eat(","));
        this.expectCloseAngle();
      }
      type = { kind: "name", name, args, from, to: this.lastEnd };
    }
    while (this.is("[") && this.is("]", this.peek())) {
      this.at += 2;
      type = { kind: "array", element: type, from, to: this.lastEnd };
    }
    return type;
  }

  // `>>` closes two type argument lists at once.
  private expectCloseAngle() {
    const token = this.token;
    if (token.kind === "punct" && token.value.startsWith(">") && token.value.length > 1) {
      this.tokens[this.at] = { ...token, value: token.value.slice(1), from: token.from + 1 };
      return;
    }
    this.expect(">");
  }

  expression(): SExpr {
    return this.assignment();
  }

  expectEnd() {
    if (this.token.kind !== "eof") this.fail("Only one expression goes here.");
  }

  private assignment(): SExpr {
    const from = this.token.from;
    if (this.isArrow()) return this.arrow();
    const target = this.conditional();
    const token = this.token;
    if (token.kind === "punct" && ASSIGN.has(token.value)) {
      this.at++;
      if (target.kind !== "ident" && target.kind !== "member" && target.kind !== "index")
        this.fail("You can only set a variable, a field or an item.", token);
      const value = this.assignment();
      return { kind: "assign", op: token.value, target, value, from, to: this.lastEnd };
    }
    if (token.kind === "punct" && ["&&=", "||=", "??=", ">>>="].includes(token.value))
      this.fail(`Sprocket doesn't support \`${token.value}\` yet.`);
    return target;
  }

  private isArrow(): boolean {
    let i = this.at;
    if (this.is("async", this.tokens[i]) && !this.tokens[i + 1]!.newline) {
      const next = this.tokens[i + 1]!;
      if (this.is("(", next) || (next.kind === "ident" && this.is("=>", this.tokens[i + 2]))) i++;
    }
    const first = this.tokens[i]!;
    if (first.kind === "ident" && this.is("=>", this.tokens[i + 1])) return true;
    if (!this.is("(", first)) return false;
    let depth = 0;
    for (; i < this.tokens.length; i++) {
      const t = this.tokens[i]!;
      if (this.is("(", t)) depth++;
      else if (this.is(")", t) && --depth === 0) {
        const after = this.tokens[i + 1]!;
        return this.is("=>", after) || (this.is(":", after) && this.looksLikeReturnType(i + 2));
      } else if (t.kind === "eof") return false;
    }
    return false;
  }

  private looksLikeReturnType(i: number) {
    for (; i < this.tokens.length; i++) {
      const t = this.tokens[i]!;
      if (this.is("=>", t)) return true;
      if (t.kind === "eof" || this.is(";", t) || this.is("{", t) || this.is(")", t)) return false;
    }
    return false;
  }

  private arrow(): SExpr {
    const from = this.token.from;
    const isAsync = this.is("async") && !this.is("=>", this.peek()) ? (this.at++, true) : false;
    let params: SParam[];
    if (this.token.kind === "ident" && !this.is("(")) {
      const name = this.ident();
      params = [{ name: name.value, from: name.from, to: name.to }];
    } else params = this.params();
    if (this.eat(":")) this.type();
    this.expect("=>");
    const body = this.is("{") ? this.block() : this.assignment();
    return { kind: "arrow", params, async: isAsync, body, from, to: this.lastEnd };
  }

  private conditional(): SExpr {
    const from = this.token.from;
    const condition = this.binary(0);
    if (!this.eat("?")) return condition;
    const then = this.assignment();
    this.expect(":");
    const otherwise = this.assignment();
    // oxlint-disable-next-line unicorn/no-thenable -- `then` is the tree's branch field, never awaited
    return { kind: "cond", condition, then, otherwise, from, to: this.lastEnd };
  }

  private binary(minPrec: number): SExpr {
    const from = this.token.from;
    let left = this.unary();
    for (;;) {
      const token = this.token;
      const prec =
        (token.kind === "punct" || token.kind === "ident") &&
        Object.hasOwn(BINARY_PREC, token.value) &&
        BINARY_PREC[token.value];
      if (!prec || prec <= minPrec) return left;
      if (token.value === "instanceof" || token.value === "in")
        this.fail(`Sprocket doesn't support \`${token.value}\` yet.`);
      if (token.value === "**") this.fail("Sprocket doesn't support `**` yet.");
      this.at++;
      const right = this.binary(prec);
      left = { kind: "binary", op: token.value, left, right, from, to: this.lastEnd };
    }
  }

  private unary(): SExpr {
    const from = this.token.from;
    const token = this.token;
    if (
      this.is("!") ||
      this.is("-") ||
      this.is("+") ||
      (this.is("typeof") && token.kind === "ident")
    ) {
      this.at++;
      const operand = this.unary();
      return { kind: "unary", op: token.value as "!", operand, from, to: this.lastEnd };
    }
    if (this.is("~")) this.fail("Sprocket doesn't support `~` yet.");
    if (this.is("await")) {
      this.at++;
      const operand = this.unary();
      return { kind: "await", operand, from, to: this.lastEnd };
    }
    if (this.is("++") || this.is("--")) {
      this.at++;
      const target = this.unary();
      return { kind: "update", op: token.value as "++", target, from, to: this.lastEnd };
    }
    const expr = this.postfix();
    if ((this.is("++") || this.is("--")) && !this.token.newline) {
      const op = this.token.value as "++";
      this.at++;
      return { kind: "update", op, target: expr, from, to: this.lastEnd };
    }
    if (this.is("as")) this.fail("Sprocket doesn't support `as` yet.");
    if (this.is("!") && !this.token.newline && !this.is("=", this.peek())) this.at++;
    return expr;
  }

  postfix(): SExpr {
    const from = this.token.from;
    let expr = this.primary();
    for (;;) {
      if (this.is(".") || this.is("?.")) {
        if (this.is("?.")) this.fail("Sprocket doesn't support `?.` yet.");
        this.at++;
        const name = this.ident("a field or method name");
        expr = {
          kind: "member",
          object: expr,
          name: name.value,
          nameFrom: name.from,
          from,
          to: this.lastEnd,
        };
      } else if (this.is("[") && !this.token.newline) {
        this.at++;
        const index = this.expression();
        this.expect("]");
        expr = { kind: "index", object: expr, index, from, to: this.lastEnd };
      } else if (this.is("(") || (this.is("<") && this.typeArgsAhead())) {
        const typeArgs: TypeNode[] = [];
        if (this.eat("<")) {
          do typeArgs.push(this.type());
          while (this.eat(","));
          this.expectCloseAngle();
        }
        const args = this.args();
        expr = { kind: "call", callee: expr, args, typeArgs, from, to: this.lastEnd };
      } else if (
        this.is("!") &&
        !this.token.newline &&
        !this.is("=", this.peek()) &&
        this.isPostfixBang()
      ) {
        this.at++;
      } else return expr;
    }
  }

  private isPostfixBang() {
    const next = this.peek();
    return this.is(".", next) || this.is("[", next) || this.is("(", next);
  }

  private typeArgsAhead(): boolean {
    let depth = 0;
    for (let i = this.at; i < this.tokens.length; i++) {
      const t = this.tokens[i]!;
      if (this.is("<", t)) depth++;
      else if (t.kind === "punct" && t.value.startsWith(">") && /^>+$/.test(t.value)) {
        depth -= t.value.length;
        if (depth <= 0) return this.is("(", this.tokens[i + 1]);
      } else if (
        t.kind !== "ident" &&
        !this.is("[", t) &&
        !this.is("]", t) &&
        !this.is("|", t) &&
        !this.is(",", t)
      )
        return false;
    }
    return false;
  }

  private args(): SExpr[] {
    this.expect("(");
    const args: SExpr[] = [];
    while (!this.is(")")) {
      if (this.is("...")) this.fail("Sprocket doesn't support `...` yet.");
      args.push(this.assignment());
      if (!this.eat(",")) break;
    }
    this.expect(")", "`)` to close the inputs");
    return args;
  }

  private primary(): SExpr {
    const token = this.token;
    const from = token.from;
    const done = <T extends object>(node: T) => ({ ...node, from, to: this.lastEnd });
    switch (token.kind) {
      case "num": {
        this.at++;
        if (token.value.endsWith("n"))
          this.fail("Sprocket doesn't support big integers yet.", token);
        return done({ kind: "num" as const, value: Number(token.value) });
      }
      case "str":
        this.at++;
        return done({ kind: "str" as const, value: token.value });
      case "hole":
        this.at++;
        return done({ kind: "hole" as const });
      case "eof":
        this.fail("The code ends early: something's missing here.");
      // falls through
      case "ident": {
        const word = token.value;
        this.at++;
        if (word === "true" || word === "false")
          return done({ kind: "bool" as const, value: word === "true" });
        if (word === "null" || word === "undefined") return done({ kind: "null" as const });
        if (word === "this") return done({ kind: "this" as const });
        if (word === "super") return done({ kind: "super" as const });
        if (word === "new") {
          const callee = this.newCallee();
          if (this.is("<")) this.fail("Sprocket doesn't support type inputs here yet.");
          const args = this.is("(") ? this.args() : [];
          return done({ kind: "new" as const, callee, args });
        }
        if (word === "function") this.fail("Use an arrow function, `() => { … }`, here.", token);
        if (UNSUPPORTED[word] && word !== "void" && word !== "delete")
          this.fail(`Sprocket doesn't support ${UNSUPPORTED[word]} yet.`, token);
        if (word === "delete" || word === "void" || word === "yield")
          this.fail(`Sprocket doesn't support \`${word}\` yet.`, token);
        return done({ kind: "ident" as const, name: word });
      }
      case "punct": {
        if (this.eat("(")) {
          const inner = this.expression();
          this.expect(")", "`)` to close the brackets");
          return inner;
        }
        if (this.eat("[")) {
          const items: SExpr[] = [];
          while (!this.is("]")) {
            if (this.is("...")) this.fail("Sprocket doesn't support `...` yet.");
            items.push(this.assignment());
            if (!this.eat(",")) break;
          }
          this.expect("]", "`]` to close the list");
          return done({ kind: "array" as const, items });
        }
        if (this.eat("{")) {
          const props: { key: string; value: SExpr; from: number }[] = [];
          while (!this.is("}")) {
            const key = this.token;
            if (key.kind !== "ident" && key.kind !== "str")
              this.fail("Expected a field name here.");
            this.at++;
            if (this.is(",") || this.is("}")) {
              props.push({
                key: key.value,
                value: { kind: "ident", name: key.value, from: key.from, to: key.to },
                from: key.from,
              });
            } else {
              this.expect(":");
              props.push({ key: key.value, value: this.assignment(), from: key.from });
            }
            if (!this.eat(",")) break;
          }
          this.expect("}", "`}` to close the record");
          return done({ kind: "object" as const, props });
        }
      }
    }
    this.fail(`Sprocket can't read ${this.describe()} here.`);
  }

  private newCallee(): SExpr {
    const from = this.token.from;
    let expr: SExpr = {
      kind: "ident",
      name: this.ident("a class name").value,
      from,
      to: this.lastEnd,
    };
    while (this.eat(".")) {
      const name = this.ident();
      expr = {
        kind: "member",
        object: expr,
        name: name.value,
        nameFrom: name.from,
        from,
        to: this.lastEnd,
      };
    }
    return expr;
  }
}

export function parseSyntax(text: string): SStmt[] {
  return new Parser(text).program();
}

export function parseSyntaxExpression(text: string, whole = false): SExpr {
  const parser = new Parser(text);
  const expr = parser.expression();
  if (whole) parser.expectEnd();
  return expr;
}
