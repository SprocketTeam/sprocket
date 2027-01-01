import { plural } from "./plural.ts";
import { keyProblem } from "./keys.ts";
import {
  ASSET_TYPES,
  arityOf,
  assignable,
  breaksOut,
  constructorOf,
  enabledBody,
  startingDefault,
  describeOne,
  describeType,
  isTextLike,
  extendsClass,
  SELF,
  types,
  withClasses,
  withoutDisabled,
  eventParams,
  type ClassDecl,
  type Expr,
  type ExtensionFields,
  type FieldDecl,
  type FunctionDecl,
  type MethodDecl,
  type Param,
  type Program,
  type SceneInfo,
  type SceneNodeInfo,
  type Stmt,
  type Type,
  unionOf,
  BUILTIN_RECORDS,
} from "./ast.ts";
import { findBlock, findExtension, type BlockKind } from "./extensions.ts";
import { builtins } from "./builtins.ts";
import { isEase } from "./ease.ts";
import { copyNamed, fromCopies, type SignalEvent } from "./copies.ts";
import { codeName, identifierOf, NAME, nameCollides } from "./names.ts";
import { optionSet, setOfType, valueProblem, type ValueSet } from "./values.ts";

// Like `!x` in TypeScript: false, 0 and "" count as false. Lists and records never would, so they're left out.
const NOT_OPERAND = types.union(types.boolean, types.number, types.text);

export interface Diagnostic {
  nodeId: string;
  message: string;
  /** The private node it's about, which Make Public would show to this script. */
  privateNode?: string;
  /** The variable that nothing makes, which a fix can make. */
  missingVariable?: string;
}

export interface CheckResult {
  diagnostics: Diagnostic[];
  types: Map<string, Type>;
  // What each checked slot asks for, by the id of the expression in it.
  expected: Map<string, Type>;
  /** The known set each checked slot takes a value from, by the id of the expression in it. */
  values: Map<string, ValueSet>;
  asyncFunctions: Set<string>;
  scopes: Map<string, VisibleVariable[]>;
}

export interface VisibleVariable {
  name: string;
  type: Type;
  constant: boolean;
}

const RESERVED = new Set([
  ..."break case catch class const continue debugger default delete do else enum export extends false finally for function if import in instanceof new null return super switch this throw true try typeof var void while with yield let static implements interface package private protected public await async type of any number string boolean undefined".split(
    " ",
  ),
  // Names the TypeScript view relies on, and the ones strict mode forbids
  ..."console String Number Math onStart nextFrame randomInt storage constructor".split(" "),
  ..."onClone onFrame onKey onKeyUp on currentNode subscenes tween spawn loadScene isPrefabOf".split(
    " ",
  ),
  ..."eval arguments Infinity NaN".split(" "),
  ...Object.values(builtins).flatMap((b) => (b.runtimeImport ? [b.runtimeImport] : [])),
  ...Object.keys(builtins),
  ...Object.values(ASSET_TYPES),
]);

interface Binding {
  type: Type;
  constant: boolean;
}

type Scope = Map<string, Binding>;

type ReturnTarget = { kind: "function"; name: string; returns: Type } | { kind: "script" };

interface ClassContext {
  decl: ClassDecl;
  static: boolean;
  constructing: boolean;
}

type Member = FieldDecl | MethodDecl;

export function check(program: Program, scene: SceneInfo = { nodes: {} }): CheckResult {
  return withClasses(program.classes, () => {
    const live = withoutDisabled(program);
    const result = new Checker(live, scene).run();
    if (live === program) return result;
    // The canvas still asks about disabled blocks; only their problems don't count.
    const all = new Checker(program, scene).run();
    const both = <K, V>(rest: Map<K, V>, own: Map<K, V>) => new Map([...rest, ...own]);
    return {
      ...result,
      types: both(all.types, result.types),
      expected: both(all.expected, result.expected),
      values: both(all.values, result.values),
      scopes: both(all.scopes, result.scopes),
    };
  });
}

/** Async methods are keyed by name alone, so a call can be awaited whatever class runs it. */
export const methodKey = (name: string) => `.${name}`;

const isMemberKind = <K extends Member["kind"]>(
  member: Member,
  kind: K,
): member is Extract<Member, { kind: K }> => member.kind === kind;

class Checker {
  private readonly diagnostics: Diagnostic[] = [];
  private readonly exprTypes = new Map<string, Type>();
  private readonly expectedTypes = new Map<string, Type>();
  private readonly valueSets = new Map<string, ValueSet>();
  private readonly savedKeys = new Map<string, Set<string>>();
  private readonly visibleAt = new Map<string, VisibleVariable[]>();
  private readonly records = new Map<string, Map<string, Type>>();
  private readonly functions = new Map<string, FunctionDecl>();
  private readonly classes = new Map<string, ClassDecl>();
  private scopes: Scope[] = [];
  private returnTarget: ReturnTarget = { kind: "script" };
  private paced: string | null = null;
  /** How many loops are around the statement being checked. */
  private loops = 0;
  private inClass: ClassContext | null = null;
  private superSlot: string | null = null;
  private beforeSuper = false;
  /** The `super` whose method is being called, the one place it can be. */
  private superTarget: Expr | null = null;
  private readonly named: { id: string; name: string }[] = [];

  constructor(
    private readonly program: Program,
    private readonly scene: SceneInfo,
  ) {}

  run(): CheckResult {
    this.declareRecords();
    this.declareClasses();
    this.declareFunctions();

    const globals: Scope = new Map();
    this.scopes = [globals];
    for (const store of this.program.stores ?? []) {
      this.checkName(store.id, store.name);
      this.checkTypeExists(store.id, store.value);
      if (holdsObjects(store.value))
        this.report(
          store.id,
          "Saved data can hold numbers, text, lists, and records, but not objects.",
        );
      if (nameCollides(globals.keys(), store.name))
        this.report(store.id, `There's already saved data called \`${store.name}\`.`);
      globals.set(store.name, { type: types.store(store.value), constant: true });
    }
    // Static fields are set up before the variables, so they only see saved data.
    const storesOnly: Scope = new Map(globals);
    for (const global of this.program.globals) {
      this.visibleAt.set(global.id, this.visible());
      if (nameCollides(this.functions.keys(), global.name))
        this.report(global.id, `There's already a function called \`${global.name}\`.`);
      if (nameCollides(this.classes.keys(), global.name))
        this.report(global.id, `There's already a class called \`${global.name}\`.`);
      this.checkStmt(global);
      const type = globals.get(global.name)?.type;
      if (global.saved && type && holdsObjects(type))
        this.report(
          global.id,
          "A saved variable can hold numbers, text, lists, and records, but not objects.",
        );
      if (global.storage && !global.saved)
        this.report(global.id, "A variable an extension keeps is a saved one: turn on Saved too.");
    }

    for (const fn of this.program.functions) {
      this.checkFunction(fn, globals);
      this.checkOverNode(fn);
    }
    this.checkClasses(storesOnly, globals);

    for (const script of this.program.scripts) {
      this.returnTarget = { kind: "script" };
      this.scopes = [globals];
      const { event } = script;
      if (event.kind === "cloned" && !this.scene.self)
        this.report(script.id, "Only a node's own script can start as a clone.");
      if (event.kind === "extension") this.checkExtension(script.id, event, ["hat"]);
      if (event.kind === "key") {
        const problem = keyProblem(event.key);
        if (problem) this.report(script.id, problem);
      }
      if (event.kind === "signal" && fromCopies(event)) this.checkCopyEvent(script.id, event);
      else if (event.kind === "signal") {
        const node = this.scene.nodes[event.node];
        if (!node) this.reportNoNode(script.id, event.node);
        else if (!node.signals[event.signal])
          this.report(
            script.id,
            `A ${node.type} doesn't send \`${event.signal}\`. It sends ${listOf(Object.keys(node.signals)) || "no signals"}.`,
          );
      }
      const params = eventParams(event);
      if (event.kind === "signal" || params.length)
        this.scopes.push(new Map(params.map((p) => [p.name, { type: p.type, constant: false }])));
      this.checkBlock(script.body, `${script.id}:body`);
    }

    const asyncFunctions = this.findAsyncFunctions();
    for (const global of this.program.globals) {
      for (const call of pausingCalls(global.value, asyncFunctions)) {
        this.report(
          call.id,
          `\`${call.name}\` pauses, so it can't be used to set up a variable before the program starts.`,
        );
      }
    }
    for (const decl of this.program.classes ?? []) {
      for (const member of decl.members) {
        if (member.kind === "field" && member.value) {
          for (const call of pausingCalls(member.value, asyncFunctions))
            this.report(call.id, `\`${call.name}\` pauses, so it can't set up a field.`);
        }
        if (member.kind === "constructor" && pauses(member.body, asyncFunctions))
          this.report(
            member.id,
            `A constructor can't pause: \`new ${decl.name}\` gives back the object right away.`,
          );
      }
    }

    this.checkSpellings();
    for (const [id, set] of this.valueSets)
      if (set.kind === "saved")
        this.valueSets.set(id, { ...set, keys: [...(this.savedKeys.get(set.store) ?? [])] });
    return {
      diagnostics: this.diagnostics,
      types: this.exprTypes,
      expected: this.expectedTypes,
      values: this.valueSets,
      asyncFunctions,
      scopes: this.visibleAt,
    };
  }

  private checkCopyEvent(id: string, event: SignalEvent) {
    const copy = copyNamed(this.scene, event.node);
    if (!copy)
      return this.report(
        id,
        event.node ? `There's no scene named \`${event.node}\`.` : "Pick a scene to listen to.",
      );
    const [first, ...given] = event.params;
    const type = identifierOf(copy.scene);
    if (first!.type.kind === "instance" && first!.type.name !== type)
      this.report(
        id,
        `The first input is the copy that sent the signal, so \`${first!.name}\` is \`${type}\`.`,
      );
    const sent = copy.info.signals[event.signal];
    if (!sent)
      return this.report(
        id,
        `A ${copy.info.type} doesn't send \`${event.signal}\`. It sends ${listOf(Object.keys(copy.info.signals)) || "no signals"}.`,
      );
    for (const [i, param] of given.entries()) {
      const from = sent[i];
      if (!from)
        this.report(id, `\`${event.signal}\` doesn't send anything for \`${param.name}\`.`);
      else if (!assignable(param.type, from.type))
        this.report(id, `\`${param.name}\` is ${describeType(from.type)}.`);
    }
  }

  private declareRecords() {
    for (const record of [...BUILTIN_RECORDS, ...(this.scene.records ?? [])])
      this.records.set(record.name, new Map(record.fields.map((f) => [f.name, f.type])));
    for (const record of this.program.records) {
      this.checkName(record.id, record.name);
      if (nameCollides(this.records.keys(), record.name))
        this.report(record.id, `There's already a record called \`${record.name}\`.`);
      this.records.set(record.name, new Map());
    }
    for (const record of this.program.records) {
      const fields = this.records.get(record.name)!;
      for (const field of record.fields) {
        this.checkName(record.id, field.name);
        this.checkTypeExists(record.id, field.type);
        if (nameCollides(fields.keys(), field.name))
          this.report(record.id, `\`${record.name}\` has two fields called \`${field.name}\`.`);
        fields.set(field.name, field.type);
      }
    }
  }

  private declareFunctions() {
    for (const fn of this.program.functions) {
      this.checkName(fn.id, fn.name);
      if (nameCollides(this.functions.keys(), fn.name))
        this.report(fn.id, `There's already a function called \`${fn.name}\`.`);
      if (nameCollides(this.classes.keys(), fn.name))
        this.report(fn.id, `There's already a class called \`${fn.name}\`.`);
      this.functions.set(fn.name, fn);
      this.checkTypeExists(fn.id, fn.returns);
      this.checkParams(fn.id, `\`${fn.name}\``, fn.params);
    }
  }

  private checkParams(id: string, owner: string, params: Param[]) {
    const seen = new Set<string>();
    for (const param of params) {
      this.checkName(id, param.name);
      this.checkTypeExists(id, param.type);
      if (nameCollides(seen, param.name))
        this.report(id, `${owner} has two inputs called \`${param.name}\`.`);
      seen.add(param.name);
      if (param.default === undefined) {
        if (params.slice(0, params.indexOf(param)).some((p) => p.default !== undefined))
          this.report(
            id,
            `\`${param.name}\` needs a value, so it must come before the optional inputs.`,
          );
      } else if (startingDefault(param.type) === undefined) {
        this.report(id, `Only number, text, and boolean inputs can be optional.`);
      } else if (typeof param.default !== typeof startingDefault(param.type)) {
        this.report(
          id,
          `\`${param.name}\` is ${describeOne(param.type)}, so its default must be one too.`,
        );
      }
    }
  }

  private declareClasses() {
    const all = this.program.classes ?? [];
    for (const decl of all) {
      this.checkName(decl.id, decl.name);
      if (
        nameCollides(this.classes.keys(), decl.name) ||
        nameCollides(this.records.keys(), decl.name)
      )
        this.report(decl.id, `There's already a type called \`${decl.name}\`.`);
      this.classes.set(decl.name, decl);
    }
    for (const decl of all) {
      if (decl.extends && !this.classes.has(decl.extends))
        this.report(decl.id, `There's no class called \`${decl.extends}\`.`);
      else if (decl.extends && extendsClass(decl.extends, decl.name))
        this.report(
          decl.id,
          `\`${decl.name}\` can't extend \`${decl.extends}\`, because \`${decl.extends}\` already extends it.`,
        );
      const seen = new Set<string>();
      let constructors = 0;
      for (const member of decl.members) {
        if (member.kind === "constructor") {
          if (++constructors > 1)
            this.report(member.id, `\`${decl.name}\` already has a constructor.`);
          this.checkParams(member.id, "The constructor", member.params);
          continue;
        }
        this.checkName(member.id, member.name);
        const key = `${member.static}:${codeName(member.name)}`;
        if (seen.has(key))
          this.report(
            member.id,
            `\`${decl.name}\` already has a member called \`${member.name}\`.`,
          );
        seen.add(key);
        if (member.kind === "field") {
          this.checkTypeExists(member.id, member.type);
        } else {
          this.checkTypeExists(member.id, member.returns);
          this.checkParams(member.id, `\`${member.name}\``, member.params);
        }
        const inherited = decl.extends && this.findMember(decl.extends, member.name, member.static);
        if (!inherited) continue;
        const { member: parent, owner } = inherited;
        if (member.kind === "field" || parent.kind === "field")
          this.report(
            member.id,
            `\`${decl.name}\` already gets \`${member.name}\` from \`${owner.name}\`.`,
          );
        else if (!sameSignature(member, parent))
          this.report(
            member.id,
            `\`${member.name}\` replaces \`${owner.name}\`'s, so it must take the same inputs and return the same type.`,
          );
        else if (member.access !== parent.access)
          this.report(
            member.id,
            `\`${member.name}\` is ${parent.access} in \`${owner.name}\`, so it must be ${parent.access} here too.`,
          );
      }
    }
  }

  private checkFunction(fn: FunctionDecl, globals: Scope) {
    this.returnTarget = { kind: "function", name: fn.name, returns: fn.returns };
    this.scopes = [globals, paramScope(fn.params)];
    this.checkBlock(fn.body, `${fn.id}:body`, false);
    if (fn.returns.kind !== "void" && !definitelyReturns(fn.body)) {
      this.report(
        fn.id,
        `\`${fn.name}\` returns ${describeType(fn.returns)}, but it can finish without returning one.`,
      );
    }
  }

  private checkAbstract(decl: ClassDecl) {
    const seen = new Set([decl.name]);
    for (
      let up = decl.extends ? this.classes.get(decl.extends) : undefined;
      up && !seen.has(up.name);
      up = up.extends ? this.classes.get(up.extends) : undefined
    ) {
      seen.add(up.name);
      for (const m of up.members) {
        if (m.kind !== "method" || !m.abstract) continue;
        const found = this.findMember(decl.name, m.name, false);
        if (found?.member === m)
          this.report(
            decl.id,
            `\`${decl.name}\` needs the method \`${m.name}\`, because it's abstract in \`${up.name}\`.`,
          );
      }
    }
  }

  private checkClasses(storesOnly: Scope, globals: Scope) {
    for (const decl of this.program.classes ?? []) {
      if (!decl.abstract) this.checkAbstract(decl);
      for (const member of decl.members) {
        this.inClass = {
          decl,
          static: member.kind !== "constructor" && member.static,
          constructing: member.kind === "constructor",
        };
        if (member.kind === "method" && member.abstract) {
          if (!decl.abstract)
            this.report(
              member.id,
              `\`${member.name}\` is abstract, so \`${decl.name}\` has to be abstract too.`,
            );
          else if (member.static || member.access === "private")
            this.report(
              member.id,
              `\`${member.name}\` is abstract, so it can't be ${member.static ? "static" : "private"}: another class has to have it.`,
            );
        } else if (member.kind === "method") {
          this.checkFunction(member, globals);
        } else if (member.kind === "constructor") {
          this.returnTarget = { kind: "function", name: "constructor", returns: types.void };
          this.scopes = [globals, paramScope(member.params)];
          const first = member.body[0];
          this.superSlot = decl.extends ? (first?.kind === "super" ? first.id : null) : null;
          if (decl.extends && first?.kind !== "super")
            this.report(
              member.id,
              `\`${decl.name}\` extends \`${decl.extends}\`, so its constructor must start with "super".`,
            );
          this.checkBlock(member.body, `${member.id}:body`, false);
          this.superSlot = null;
        } else if (member.value) {
          this.scopes = [member.static ? storesOnly : globals];
          const valueType = this.checkExpr(member.value);
          if (valueType?.kind === "void")
            this.report(
              member.value.id,
              `This doesn't return a value, so it can't be stored in \`${member.name}\`.`,
            );
          else this.expectType(member.value, valueType, member.type, `\`${member.name}\``);
        } else if (member.static) {
          this.report(member.id, `\`${member.name}\` is static, so it needs a starting value.`);
        } else if (!assigns(constructorOf(decl)?.body ?? [], member.name)) {
          this.report(
            member.id,
            `\`${member.name}\` has no starting value, so the constructor must set it.`,
          );
        }
      }
    }
    this.inClass = null;
  }

  private findMember(
    className: string,
    name: string,
    isStatic: boolean,
  ): { member: Member; owner: ClassDecl } | undefined {
    const seen = new Set<string>();
    for (
      let decl = this.classes.get(className);
      decl && !seen.has(decl.name);
      decl = decl.extends ? this.classes.get(decl.extends) : undefined
    ) {
      seen.add(decl.name);
      const member = decl.members.find(
        (m): m is Member => m.kind !== "constructor" && m.name === name && m.static === isStatic,
      );
      if (member) return { member, owner: decl };
    }
  }

  private constructorParams(className: string): Param[] {
    const seen = new Set<string>();
    for (
      let decl = this.classes.get(className);
      decl && !seen.has(decl.name);
      decl = decl.extends ? this.classes.get(decl.extends) : undefined
    ) {
      seen.add(decl.name);
      const found = constructorOf(decl);
      if (found) return found.params;
    }
    return [];
  }

  private memberOf<K extends Member["kind"]>(
    id: string,
    className: string,
    name: string,
    isStatic: boolean,
    kind: K,
  ): Extract<Member, { kind: K }> | undefined {
    const found = this.findMember(className, name, isStatic);
    if (!found) {
      const other = this.findMember(className, name, !isStatic);
      this.report(
        id,
        !other
          ? `\`${className}\` has no ${isStatic ? "static " : ""}${kind} called \`${name}\`.`
          : isStatic
            ? `\`${name}\` belongs to each \`${className}\` object, not to the class.`
            : `\`${name}\` is static, so it belongs to \`${className}\` itself, not to each object.`,
      );
      return undefined;
    }
    const { member, owner } = found;
    if (!isMemberKind(member, kind)) {
      this.report(
        id,
        kind === "field"
          ? `\`${name}\` is a method. Call it to run it.`
          : `\`${name}\` is a field, not a method.`,
      );
      return undefined;
    }
    this.checkAccess(id, member, owner);
    return member;
  }

  private checkAccess(id: string, member: Member, owner: ClassDecl) {
    if (member.access === "public") return;
    const here = this.inClass?.decl.name;
    if (member.access === "private" && here === owner.name) return;
    if (member.access === "protected" && here && extendsClass(here, owner.name)) return;
    this.report(
      id,
      member.access === "private"
        ? `\`${member.name}\` is private, so only \`${owner.name}\`'s own code can use it.`
        : `\`${member.name}\` is protected, so only \`${owner.name}\` and classes that extend it can use it.`,
    );
  }

  private typeNameOf(expr: Expr) {
    const type = this.exprTypes.get(expr.id);
    return type?.kind === "instance" ? type.name : undefined;
  }

  private checkReadonly(id: string, className: string, name: string, target?: Expr) {
    const found = this.findMember(className, name, !target);
    if (found?.member.kind !== "field" || !found.member.readonly) return;
    const here = this.inClass;
    if (target?.kind === "this" && here?.constructing && here.decl === found.owner) return;
    this.report(
      id,
      found.member.static
        ? `\`${name}\` is readonly, so it keeps its starting value.`
        : `\`${name}\` is readonly, so only \`${found.owner.name}\`'s constructor can set it.`,
    );
  }

  private checkClassExists(id: string, name: string): boolean {
    if (this.classes.has(name)) return true;
    this.report(id, `There's no class called \`${name}\`.`);
    return false;
  }

  private checkBlock(body: Stmt[], position: string, newScope = true) {
    if (newScope) this.scopes.push(new Map());
    this.visibleAt.set(position, this.visible());
    for (const [k, stmt] of body.entries()) {
      this.visibleAt.set(stmt.id, this.visible());
      if (stmt.kind === "let") this.checkUsedBefore(body.slice(0, k), stmt);
      this.checkStmt(stmt);
      this.visibleAt.set(`${stmt.id}:after`, this.visible());
    }
    if (newScope) this.scopes.pop();
  }

  private checkStmt(stmt: Stmt): void {
    switch (stmt.kind) {
      case "let": {
        this.checkName(stmt.id, stmt.name);
        if (stmt.saved && !this.program.globals.includes(stmt))
          this.report(stmt.id, "Only a script variable can be saved, not a local one.");
        const scope = this.scopes[this.scopes.length - 1]!;
        if (nameCollides(scope.keys(), stmt.name))
          this.report(stmt.id, `\`${stmt.name}\` already exists here. Use "set" to change it.`);
        if (stmt.type) this.checkTypeExists(stmt.id, stmt.type);
        this.checkOwnName(stmt.value, stmt.name);
        const valueType = this.checkExpr(stmt.value);
        if (valueType?.kind === "void") {
          this.report(
            stmt.value.id,
            `This doesn't return a value, so it can't be stored in \`${stmt.name}\`.`,
          );
        } else if (stmt.type && valueType && !assignable(stmt.type, valueType)) {
          this.report(
            stmt.value.id,
            `\`${stmt.name}\` has type ${describeType(stmt.type)}, but this is ${describeOne(valueType)}.`,
          );
        }
        const set = setOfType(stmt.type);
        if (set) this.want(stmt.value, set);
        const type = stmt.type ?? valueType;
        if (type) scope.set(stmt.name, { type, constant: false });
        return;
      }
      case "set": {
        const binding = this.lookup(stmt.name);
        const valueType = this.checkExpr(stmt.value);
        if (!binding) return this.reportNoVariable(stmt.id, stmt.name);
        if (binding.constant)
          return this.report(
            stmt.id,
            `\`${stmt.name}\` is a loop's own variable and can't be changed.`,
          );
        this.expectType(stmt.value, valueType, binding.type, `\`${stmt.name}\``);
        return;
      }
      case "setField": {
        const fieldType = this.checkFieldAccess(stmt.id, stmt.target, stmt.name);
        this.expectType(stmt.value, this.checkExpr(stmt.value), fieldType, `\`${stmt.name}\``);
        const { target } = stmt;
        const className =
          target.kind === "this" ? this.inClass?.decl.name : this.typeNameOf(target);
        if (className) this.checkReadonly(stmt.id, className, stmt.name, target);
        return;
      }
      case "setIndex": {
        const elementType = this.checkIndexAccess(stmt.target, stmt.index, true);
        this.expectType(stmt.value, this.checkExpr(stmt.value), elementType, "This list");
        return;
      }
      case "setProp": {
        const propType = this.checkProp(stmt.id, stmt.node, stmt.name);
        this.expectType(stmt.value, this.checkExpr(stmt.value), propType, `\`${stmt.name}\``);
        const choices = this.choicesOf(stmt.node, stmt.name);
        if (choices) this.want(stmt.value, choices);
        return;
      }
      case "tween": {
        const propType = this.checkProp(stmt.id, stmt.node, stmt.name);
        const toType = this.checkExpr(stmt.to);
        if (propType && !assignable(types.number, propType))
          this.report(
            stmt.id,
            `\`${stmt.name}\` is ${describeOne(propType)}, and only numbers can tween. Use "set" to change it at once.`,
          );
        else this.expectType(stmt.to, toType, types.number, `\`${stmt.name}\``);
        this.expectType(stmt.seconds, this.checkExpr(stmt.seconds), types.number, '"tween"');
        const ease: string = stmt.ease;
        if (!isEase(ease)) this.report(stmt.id, `There's no easing called \`${ease}\`.`);
        return;
      }
      case "nodeCall": {
        const node = this.nodeNamed(stmt.id, stmt.node);
        if (node && !node.methods?.includes(stmt.name))
          this.report(stmt.id, `A ${node.type} can't \`${stmt.name}\`.`);
        const takes = node?.methodParams?.[stmt.name] ?? [];
        const args = stmt.args ?? [];
        if (node && args.length !== takes.length)
          this.report(
            stmt.id,
            `\`${stmt.name}\` takes ${plural(takes.length, "value")}, but it has ${args.length}.`,
          );
        args.forEach((arg, i) => {
          const type = this.checkExpr(arg);
          if (takes[i]) this.expectType(arg, type, takes[i].type, `\`${takes[i].name}\``);
        });
        return;
      }
      case "setStatic": {
        const valueType = this.checkExpr(stmt.value);
        if (!this.checkClassExists(stmt.id, stmt.className)) return;
        const field = this.memberOf(stmt.id, stmt.className, stmt.name, true, "field");
        if (field) this.expectType(stmt.value, valueType, field.type, `\`${stmt.name}\``);
        this.checkReadonly(stmt.id, stmt.className, stmt.name);
        return;
      }
      case "super": {
        const parent = this.inClass?.decl.extends;
        if (stmt.id !== this.superSlot || !parent) {
          for (const arg of stmt.args) this.checkExpr(arg);
          return this.report(
            stmt.id,
            '"super" can only be the first block in the constructor of a class that extends another.',
          );
        }
        this.beforeSuper = true;
        const argTypes = stmt.args.map((arg) => this.checkExpr(arg));
        this.beforeSuper = false;
        this.checkArgs(
          stmt,
          `\`${parent}\`'s constructor`,
          this.constructorParams(parent),
          argTypes,
        );
        return;
      }
      case "expr": {
        this.checkExpr(stmt.expr);
        if (!["call", "method", "staticCall"].includes(stmt.expr.kind))
          this.report(stmt.expr.id, "This value isn't used. Store it in a variable or remove it.");
        return;
      }
      case "if":
        this.expectCondition(stmt.condition, '"if"');
        this.checkBlock(stmt.thenBody, `${stmt.id}:then`);
        this.checkBlock(stmt.elseBody, `${stmt.id}:else`);
        return;
      case "while":
        this.expectCondition(stmt.condition, '"while"');
        this.checkLoop(stmt);
        return;
      case "repeat":
        this.expectType(stmt.times, this.checkExpr(stmt.times), types.number, '"repeat"');
        this.checkLoop(stmt);
        return;
      case "count":
        this.checkName(stmt.id, stmt.item);
        this.checkOwnName(stmt.from, stmt.item);
        this.checkOwnName(stmt.to, stmt.item);
        this.expectType(stmt.from, this.checkExpr(stmt.from), types.number, '"count"');
        this.expectType(stmt.to, this.checkExpr(stmt.to), types.number, '"count"');
        this.scopes.push(new Map([[stmt.item, { type: types.number, constant: true }]]));
        this.checkLoop(stmt);
        this.scopes.pop();
        return;
      case "break":
      case "continue":
        if (!this.loops) this.report(stmt.id, `"${stmt.kind}" only works inside a loop.`);
        return;
      case "forEach": {
        this.checkName(stmt.id, stmt.item);
        this.checkOwnName(stmt.list, stmt.item);
        const listType = this.checkExpr(stmt.list);
        this.scopes.push(new Map());
        if (listType?.kind === "any") {
          this.scopes[this.scopes.length - 1]!.set(stmt.item, { type: types.any, constant: true });
        } else if (listType && listType.kind !== "list") {
          this.report(
            stmt.list.id,
            `"for each" needs a list, but this is ${describeOne(listType)}.`,
          );
        } else if (listType) {
          this.scopes[this.scopes.length - 1]!.set(stmt.item, {
            type: listType.element,
            constant: true,
          });
        }
        this.checkLoop(stmt);
        this.scopes.pop();
        return;
      }
      case "forever":
        this.checkLoop(stmt);
        return;
      case "changeScene": {
        if (stmt.to) {
          this.expectType(stmt.to, this.checkExpr(stmt.to), types.scene, '"change scene to"');
          return;
        }
        if (!stmt.scene) this.report(stmt.id, "Pick a scene to go to.");
        else if (this.scene.scenes && !this.scene.scenes.includes(stmt.scene))
          this.report(stmt.id, `There's no scene named \`${stmt.scene}\`.`);
        return;
      }
      case "subscene":
        return;
      case "switchSubscene": {
        const to = this.checkExpr(stmt.to);
        if (to && to.kind !== "number" && to.kind !== "any" && !isTextLike(to))
          this.report(stmt.to.id, '"switch to subscene" takes a subscene\'s number or its name.');
        else if (stmt.to.kind === "text" && !stmt.to.value && this.scene.subscenes)
          this.report(stmt.to.id, "Pick a subscene to switch to.");
        this.want(stmt.to, { kind: "subscene" });
        return;
      }
      case "playSound":
      case "stopSound": {
        const usage =
          stmt.kind === "stopSound"
            ? '"stop sound"'
            : stmt.wait
              ? '"play sound until done"'
              : '"start sound"';
        this.expectType(stmt.sound, this.checkExpr(stmt.sound), types.text, usage);
        if (!this.scene.self)
          return this.report(stmt.id, "Only a node's own script can play its sounds.");
        this.want(stmt.sound, { kind: "sound", own: true });
        if (stmt.sound.kind === "text" && !stmt.sound.value)
          this.report(
            stmt.sound.id,
            stmt.kind === "stopSound" ? "Pick a sound to stop." : "Pick a sound to play.",
          );
        return;
      }
      case "spawn":
        this.checkSceneName(stmt.id, stmt.scene, "Pick a scene to spawn.");
        this.expectType(stmt.x, this.checkExpr(stmt.x), types.number, '"spawn"');
        this.expectType(stmt.y, this.checkExpr(stmt.y), types.number, '"spawn"');
        this.checkSpawnValues(stmt);
        return;
      case "spawnIn":
        this.checkSceneName(stmt.id, stmt.scene, "Pick a scene to spawn.");
        this.nodeNamed(stmt.id, stmt.node);
        this.checkSpawnValues(stmt);
        return;
      case "comment":
        return;
      case "clone":
        if (!stmt.node) {
          if (!this.scene.self) this.report(stmt.id, "Only a node's own script can make clones.");
        } else if (this.nodeNamed(stmt.id, stmt.node)?.module)
          this.report(stmt.id, `\`${stmt.node}\` isn't in the scene, so it can't be cloned.`);
        return;
      case "deleteClone":
        if (!this.scene.self) this.report(stmt.id, "Only a node's own script can make clones.");
        return;
      case "extension": {
        const found = this.checkExtension(stmt.id, stmt, ["statement", "c-block"]);
        if (found?.block.kind !== "c-block") return;
        const outer = this.paced;
        const { loops } = this;
        this.paced = blockName(found.block.text);
        this.loops = 0;
        this.checkBlock(stmt.body, `${stmt.id}:body`);
        if (stmt.catchBody) this.checkBlock(stmt.catchBody, `${stmt.id}:catch`);
        this.paced = outer;
        this.loops = loops;
        return;
      }
      case "return": {
        if (this.paced)
          return this.report(
            stmt.id,
            `The blocks inside "${this.paced}" run later, so they can't return from here.`,
          );
        const target = this.returnTarget;
        const valueType = stmt.value ? this.checkExpr(stmt.value) : undefined;
        if (target.kind === "script" || target.returns.kind === "void") {
          if (stmt.value)
            this.report(
              stmt.value.id,
              target.kind === "script"
                ? "A script can't give back a value. Right-click the return block and pick Remove value."
                : `\`${target.name}\` doesn't return a value.`,
            );
          return;
        }
        if (!stmt.value)
          return this.report(
            stmt.id,
            `\`${target.name}\` needs to return ${describeOne(target.returns)}.`,
          );
        this.expectType(stmt.value, valueType ?? null, target.returns, `\`${target.name}\``);
        return;
      }
    }
  }

  private checkExpr(expr: Expr): Type | null {
    const type = this.inferExpr(expr);
    if (type) this.exprTypes.set(expr.id, type);
    return type;
  }

  private inferExpr(expr: Expr): Type | null {
    switch (expr.kind) {
      case "number":
        return types.number;
      case "text":
        return types.text;
      case "boolean":
        return types.boolean;
      case "var": {
        const binding = this.lookup(expr.name);
        if (!binding) this.reportNoVariable(expr.id, expr.name);
        return binding?.type ?? null;
      }
      case "unary": {
        const operand = this.checkExpr(expr.operand);
        if (!operand) return null;
        const not = expr.op === "not";
        if (!assignable(not ? NOT_OPERAND : types.number, operand)) {
          this.report(
            expr.operand.id,
            not
              ? `"not" works on true or false, a number, or text, but this is ${describeType(operand)}.`
              : `"negative" needs a number, but this is ${describeType(operand)}.`,
          );
          return null;
        }
        return not ? types.boolean : types.number;
      }
      case "conditional": {
        this.expectCondition(expr.condition, '"if then else"');
        const then = this.checkExpr(expr.then);
        const otherwise = this.checkExpr(expr.otherwise);
        return then && otherwise ? unionOf([then, otherwise]) : null;
      }
      case "binary":
        return this.inferBinary(expr);
      case "call":
        return this.inferCall(expr);
      case "list": {
        this.checkTypeExists(expr.id, expr.elementType);
        for (const item of expr.items)
          this.expectType(item, this.checkExpr(item), expr.elementType, "This list");
        return types.list(expr.elementType);
      }
      case "record": {
        const fields = this.records.get(expr.name);
        if (!fields) {
          for (const field of expr.fields) this.checkExpr(field.value);
          this.report(expr.id, `There's no record called \`${expr.name}\`.`);
          return null;
        }
        const given = new Set<string>();
        for (const field of expr.fields) {
          const valueType = this.checkExpr(field.value);
          const fieldType = fields.get(field.name);
          if (!fieldType) {
            this.report(field.value.id, `\`${expr.name}\` has no field called \`${field.name}\`.`);
            continue;
          }
          given.add(field.name);
          this.expectType(field.value, valueType, fieldType, `\`${field.name}\``);
        }
        const missing = [...fields.keys()].filter((name) => !given.has(name));
        if (missing.length)
          this.report(
            expr.id,
            `A new \`${expr.name}\` needs ${missing.map((m) => `\`${m}\``).join(", ")}.`,
          );
        return types.record(expr.name);
      }
      case "field":
        return this.checkFieldAccess(expr.id, expr.target, expr.name);
      case "index":
        return this.checkIndexAccess(expr.target, expr.index, false);
      case "prop":
        return this.checkProp(expr.id, expr.node, expr.name);
      case "isA":
        this.expectType(expr.node, this.checkExpr(expr.node), types.text, '"is prefab of"');
        this.want(expr.node, { kind: "node" });
        this.checkSceneName(expr.id, expr.scene, "Pick a scene.");
        return types.boolean;
      case "extension":
        return this.checkExtension(expr.id, expr, ["reporter"])?.block.returns ?? null;
      case "new": {
        const argTypes = expr.args.map((arg) => this.checkExpr(arg));
        if (!this.checkClassExists(expr.id, expr.name)) return null;
        if (this.classes.get(expr.name)!.abstract) {
          this.report(
            expr.id,
            `\`${expr.name}\` is abstract, so make a class that extends it instead.`,
          );
          return types.instance(expr.name);
        }
        const params = this.constructorParams(expr.name);
        if (!this.checkArgs(expr, `\`new ${expr.name}\``, params, argTypes)) return null;
        return types.instance(expr.name);
      }
      case "this": {
        const here = this.inClass;
        if (!here || here.static) {
          this.report(
            expr.id,
            here
              ? "A static member belongs to the class, not an object, so it has no `this`."
              : "Only a class's methods and constructor have `this`.",
          );
          return null;
        }
        if (this.beforeSuper)
          this.report(expr.id, '`this` isn\'t ready until "super" has finished.');
        return types.instance(here.decl.name);
      }
      case "parent": {
        const here = this.inClass;
        if (!here || here.static || !here.decl.extends) {
          this.report(
            expr.id,
            "Only the methods and constructor of a class that extends another have `super`.",
          );
          return null;
        }
        if (expr !== this.superTarget) {
          this.report(expr.id, "`super` only runs a method, like `super.speak()`.");
          return null;
        }
        if (this.beforeSuper)
          this.report(expr.id, '`super` isn\'t ready until "super" has finished.');
        return this.classes.has(here.decl.extends) ? types.instance(here.decl.extends) : null;
      }
      case "static": {
        if (!this.checkClassExists(expr.id, expr.className)) return null;
        return this.memberOf(expr.id, expr.className, expr.name, true, "field")?.type ?? null;
      }
      case "method":
      case "staticCall":
        return this.inferMethodCall(expr);
      case "hole":
        this.report(expr.id, "This slot is empty. Pick a block to put in it.");
        return null;
    }
  }

  private inferBinary(expr: Extract<Expr, { kind: "binary" }>): Type | null {
    const left = this.checkExpr(expr.left);
    const right = this.checkExpr(expr.right);
    if (!left || !right) return null;
    const both = (type: Type) => assignable(type, left) && assignable(type, right);
    if (expr.op === "and" || expr.op === "or") return this.inferLogic(expr, left, right);
    if (left.kind === "any" || right.kind === "any") {
      if (expr.op === "+") return types.any;
      if (["-", "*", "/", "%", "&", "|", "^", "<<", ">>"].includes(expr.op)) return types.number;
      return types.boolean;
    }
    const fail = (message: string) => {
      this.report(expr.id, message);
      return null;
    };

    switch (expr.op) {
      case "+":
        if (both(types.number)) return types.number;
        if (both(types.text)) return types.text;
        if (
          (isTextLike(left) && right.kind === "number") ||
          (left.kind === "number" && isTextLike(right))
        ) {
          return fail(
            "Can't add text and a number. Join them as text with `toText`, or add them as numbers with `toNumber`.",
          );
        }
        return fail(
          `Can't add ${describeOne(left)} and ${describeOne(right)}. "+" adds two numbers or joins two texts.`,
        );
      case "-":
      case "*":
      case "/":
      case "%":
      case "&":
      case "|":
      case "^":
      case "<<":
      case ">>":
        if (both(types.number)) return types.number;
        return fail(
          `"${expr.op}" works on numbers, but got ${describeOne(left)} and ${describeOne(right)}.`,
        );
      case "==":
      case "!=":
        this.wantOther(expr.left, left, expr.right);
        this.wantOther(expr.right, right, expr.left);
        if (assignable(left, right) || assignable(right, left)) return types.boolean;
        return fail(
          `Can't compare ${describeOne(left)} with ${describeOne(right)}; they're never equal.`,
        );
      case "<":
      case ">":
      case "<=":
      case ">=":
        if (both(types.number) || both(types.text)) return types.boolean;
        return fail(
          `"${expr.op}" compares two numbers or two texts, but got ${describeOne(left)} and ${describeOne(right)}.`,
        );
    }
  }

  /** As in TypeScript, `and` and `or` give one of their values, so both have to be the same type. */
  private inferLogic(
    expr: Extract<Expr, { kind: "binary" }>,
    left: Type,
    right: Type,
  ): Type | null {
    if ([left, right].some((t) => t.kind === "void" || t.kind === "store")) {
      this.report(
        expr.id,
        `"${expr.op}" needs two values, but got ${describeOne(left)} and ${describeOne(right)}.`,
      );
      return null;
    }
    // A value typed in follows the type of the one beside it.
    if (isLiteral(expr.right) && left.kind !== "any") this.expectedTypes.set(expr.right.id, left);
    else if (isLiteral(expr.left) && right.kind !== "any")
      this.expectedTypes.set(expr.left.id, right);
    if (left.kind === "boolean" || right.kind === "boolean") {
      if (assignable(types.boolean, left) && assignable(types.boolean, right)) return types.boolean;
    } else if (assignable(left, right) || assignable(right, left)) {
      if (left.kind === "list" && right.kind === "list")
        return left.element.kind === "any" || !assignable(left, right) ? right : left;
      return unionOf([left, right]);
    }
    this.report(
      expr.id,
      `"${expr.op}" needs two values of the same type, but got ${describeOne(left)} and ${describeOne(right)}.`,
    );
    return null;
  }

  private inferCall(expr: Extract<Expr, { kind: "call" }>): Type | null {
    const argTypes = expr.args.map((arg) => this.checkExpr(arg));
    const builtin = builtins[expr.name];
    const fn = this.functions.get(expr.name);
    if (!builtin && !fn) {
      this.report(expr.id, `There's no function called \`${expr.name}\`.`);
      return null;
    }
    builtin?.takes?.forEach((set, i) => {
      const arg = expr.args[i];
      if (set && arg) this.want(arg, set);
    });
    if (builtin) this.wantItems(expr, argTypes[0]);
    const known = argTypes.filter((t) => t !== null);
    if (known.length < argTypes.length) return null;

    if (builtin) {
      const result = builtin.check(known);
      if (typeof result === "string") {
        this.report(expr.id, result);
        return null;
      }
      return result;
    }

    return this.checkArgs(expr, `\`${fn!.name}\``, fn!.params, known) ? fn!.returns : null;
  }

  private inferMethodCall(expr: Extract<Expr, { kind: "method" | "staticCall" }>): Type | null {
    if (expr.kind === "method") this.superTarget = expr.target;
    const targetType = expr.kind === "method" ? this.checkExpr(expr.target) : null;
    const argTypes = expr.args.map((arg) => this.checkExpr(arg));
    let className: string;
    if (expr.kind === "staticCall") {
      if (!this.checkClassExists(expr.id, expr.className)) return null;
      className = expr.className;
    } else {
      if (!targetType) return null;
      if (targetType.kind === "any") return types.any;
      if (targetType.kind !== "instance") {
        this.report(expr.id, `Only objects have methods, but this is ${describeOne(targetType)}.`);
        return null;
      }
      className = targetType.name;
    }
    const isStatic = expr.kind === "staticCall";
    const method = this.memberOf(expr.id, className, expr.name, isStatic, "method");
    if (!method) return null;
    if (method.abstract && expr.kind === "method" && expr.target.kind === "parent")
      this.report(
        expr.id,
        `\`${method.name}\` is abstract in \`${className}\`, so \`super\` has nothing to run.`,
      );
    return this.checkArgs(expr, `\`${method.name}\``, method.params, argTypes)
      ? method.returns
      : null;
  }

  private checkArgs(
    call: { id: string; args: Expr[] },
    label: string,
    params: Param[],
    argTypes: (Type | null)[],
  ): boolean {
    const { required, max } = arityOf(params);
    const given = argTypes.length;
    if (given < required || given > max) {
      const count =
        required === max
          ? plural(max, "input")
          : `${given < required ? `at least ${required}` : `at most ${max}`} inputs`;
      this.report(call.id, `${label} takes ${count}, but got ${given}.`);
      return false;
    }
    argTypes.forEach((type, i) => {
      const param = params[i]!;
      this.expectType(call.args[i]!, type, param.type, `\`${param.name}\``);
    });
    return true;
  }

  private checkFieldAccess(id: string, target: Expr, name: string): Type | null {
    const targetType = this.checkExpr(target);
    if (!targetType) return null;
    if (targetType.kind === "any") return types.any;
    if (targetType.kind === "instance") {
      const copy = !this.classes.has(targetType.name) && copyNamed(this.scene, targetType.name);
      if (copy) return this.propOf(id, copy.info, name, `\`${copy.scene}\``);
      return this.memberOf(id, targetType.name, name, false, "field")?.type ?? null;
    }
    if (targetType.kind !== "record") {
      this.report(
        id,
        `Only records and objects have fields, but this is ${describeOne(targetType)}.`,
      );
      return null;
    }
    const fieldType = this.records.get(targetType.name)?.get(name);
    if (!fieldType) this.report(id, `\`${targetType.name}\` has no field called \`${name}\`.`);
    return fieldType ?? null;
  }

  private nodeNamed(id: string, nodeName: string): SceneNodeInfo | null {
    if (nodeName === SELF && !this.scene.self) {
      this.report(id, "Only a node's own script has a `self`.");
      return null;
    }
    const node = own(this.scene.nodes, nodeName === SELF ? this.scene.self! : nodeName);
    if (!node) this.reportNoNode(id, nodeName);
    return node ?? null;
  }

  private reportNoVariable(id: string, name: string) {
    this.report(id, `There's no variable called \`${name}\`.`);
    this.diagnostics.at(-1)!.missingVariable = name;
  }

  private reportNoNode(id: string, name: string) {
    this.report(id, this.noNode(name));
    if (this.scene.hidden?.[name]) this.diagnostics.at(-1)!.privateNode = name;
  }

  private noNode(name: string) {
    const parent = this.scene.hidden?.[name];
    return parent
      ? `\`${name}\` is private to \`${parent}\`. To use it here, right-click \`${name}\` in the Scene tree and pick Make Public.`
      : `There's no node called \`${name}\`.`;
  }

  private checkSpawnValues(stmt: Extract<Stmt, { kind: "spawn" | "spawnIn" }>) {
    const known = this.scene.spawnValues?.[stmt.scene] ?? {};
    const seen = new Set<string>();
    for (const { name, value } of stmt.values ?? []) {
      const actual = this.checkExpr(value);
      const found = Object.keys(known).find((n) => codeName(n) === codeName(name));
      if (seen.has(name)) this.report(value.id, `\`${name}\` is set twice.`);
      seen.add(name);
      if (found) this.expectType(value, actual, known[found]!, `\`${name}\``);
      else if (this.scene.spawnValues?.[stmt.scene])
        this.report(value.id, `\`${stmt.scene}\` has no public variable called \`${name}\`.`);
    }
  }

  private checkProp(id: string, nodeName: string, name: string): Type | null {
    const node = this.nodeNamed(id, nodeName);
    return node && this.propOf(id, node, name, `A ${node.type}`);
  }

  private propOf(id: string, node: SceneNodeInfo, name: string, what: string): Type | null {
    const type = own(node.props, name);
    const file = own(node.privateFields, name);
    if (!type && file)
      this.report(
        id,
        `\`${name}\` is private to ${file}.ts. Make it public there (right-click its \`let\`) to use it from another script.`,
      );
    else if (!type) this.report(id, `${what} has no property called \`${name}\`.`);
    return type ?? null;
  }

  private checkIndexAccess(target: Expr, index: Expr, forWrite: boolean): Type | null {
    const targetType = this.checkExpr(target);
    this.expectType(index, this.checkExpr(index), types.number, "A position");
    if (!targetType) return null;
    if (targetType.kind === "any") return types.any;
    if (targetType.kind === "list") return targetType.element;
    if (isTextLike(targetType) && !forWrite) return types.text;
    this.report(
      target.id,
      forWrite
        ? `Only list items can be changed by position, but this is ${describeOne(targetType)}.`
        : `Only lists and texts have positions, but this is ${describeOne(targetType)}.`,
    );
    return null;
  }

  private expectCondition(condition: Expr, where: string) {
    this.expectType(condition, this.checkExpr(condition), types.boolean, where);
  }

  private choicesOf(nodeName: string, prop: string): ValueSet | undefined {
    const node = this.scene.nodes[nodeName === SELF ? (this.scene.self ?? "") : nodeName];
    const choices = node?.choices?.[prop];
    return choices && optionSet(prop, choices);
  }

  /** The slot takes one of a known set of values, so a value typed there has to be in it. */
  private want(expr: Expr, set: ValueSet, reports = true) {
    this.valueSets.set(expr.id, set);
    if (expr.kind === "conditional") {
      this.want(expr.then, set, reports);
      this.want(expr.otherwise, set, reports);
    } else if (expr.kind === "binary" && (expr.op === "and" || expr.op === "or")) {
      this.want(expr.left, set, reports);
      this.want(expr.right, set, reports);
    }
    const problem = reports && expr.kind === "text" && valueProblem(set, expr.value, this.scene);
    if (problem) this.report(expr.id, problem);
  }

  /** What `value` is compared with comes from the same set. */
  private wantOther(value: Expr, type: Type, other: Expr) {
    const known =
      value.kind === "prop"
        ? (this.choicesOf(value.node, value.name) ?? setOfType(type))
        : setOfType(type);
    if (known) return this.want(other, known);
    const given = value.kind === "call" ? builtins[value.name]?.gives : undefined;
    if (given) this.want(other, given, false);
  }

  /** A list's items and saved values are typed, so what goes in them is too. */
  private wantItems(call: Extract<Expr, { kind: "call" }>, holder: Type | null | undefined) {
    const [target, second, third] = call.args;
    if (holder?.kind === "list" && (call.name === "push" || call.name === "contains") && second) {
      const set = setOfType(holder.element);
      if (set) this.want(second, set);
    }
    if (holder?.kind !== "store" || target?.kind !== "var" || !second) return;
    if (!this.savedKeys.has(target.name)) this.savedKeys.set(target.name, new Set());
    const keys = this.savedKeys.get(target.name)!;
    if (second.kind === "text" && second.value) keys.add(second.value);
    this.valueSets.set(second.id, { kind: "saved", store: target.name, keys: [] });
    const set = setOfType(holder.value);
    if (third && set) this.want(third, set);
  }

  private expectType(expr: Expr, actual: Type | null, expected: Type | null, subject: string) {
    if (expected) this.expectedTypes.set(expr.id, expected);
    const set = setOfType(expected);
    if (set) this.want(expr, set);
    if (!actual || !expected || assignable(expected, actual)) return;
    this.report(
      expr.id,
      `${subject} needs ${describeOne(expected)}, but this is ${describeOne(actual)}.`,
    );
  }

  private checkTypeExists(id: string, type: Type): void {
    if (type.kind === "list") return this.checkTypeExists(id, type.element);
    if (type.kind === "union") return type.options.forEach((t) => this.checkTypeExists(id, t));
    if (type.kind === "store") return this.checkTypeExists(id, type.value);
    if (type.kind === "record" && !this.records.has(type.name))
      this.report(id, `There's no record called \`${type.name}\`.`);
    if (
      type.kind === "instance" &&
      !this.classes.has(type.name) &&
      !copyNamed(this.scene, type.name)
    )
      this.report(id, `There's no class called \`${type.name}\`.`);
  }

  // A `let` covers its whole block in TypeScript, so an earlier use of an outer variable of that name would read it.
  private checkUsedBefore(before: Stmt[], decl: Extract<Stmt, { kind: "let" }>) {
    if (
      this.scopes.length < 2 ||
      !this.scopes.slice(0, -1).some((s) => nameCollides(s.keys(), decl.name))
    )
      return;
    const code = codeName(decl.name);
    const used = [...walkStmts(before)].find(
      (n) => (n.kind === "var" || n.kind === "set") && codeName(n.name) === code,
    );
    if (used)
      this.report(
        decl.id,
        `\`${decl.name}\` is used above, so a new variable here can't have that name. Pick a different name.`,
      );
  }

  // In TypeScript the new variable's scope covers its own value, where it isn't set yet.
  private checkLoop(stmt: { id: string; body: Stmt[] }) {
    this.loops++;
    this.checkBlock(stmt.body, `${stmt.id}:body`);
    this.loops--;
  }

  private checkOwnName(value: Expr, name: string) {
    const own = [...walkExpr(value)].find(
      (e) => e.kind === "var" && codeName(e.name) === codeName(name),
    );
    if (own)
      this.report(
        own.id,
        `\`${name}\` is used in its own value. Give the new variable a different name.`,
      );
  }

  private checkName(id: string, name: string) {
    if (!NAME.test(name)) {
      this.report(
        id,
        `\`${name}\` can't be used as a name. Use letters, digits, spaces and _, and don't start with a digit.`,
      );
    } else if (RESERVED.has(codeName(name))) {
      this.report(id, `\`${name}\` is a reserved word. Pick a different name.`);
    } else {
      this.named.push({ id, name });
    }
  }

  // In a game a script is a class, so its function would hide the node's method, and
  // `this.grabFocus()` in one called `grabFocus` would only call itself.
  private checkOverNode(fn: FunctionDecl) {
    const self = this.scene.self ? this.scene.nodes[this.scene.self] : undefined;
    if (!self || !this.scene.game) return;
    const name = codeName(fn.name);
    const own = [...(self.methods ?? []), ...Object.keys(self.methodParams ?? {})];
    if (own.includes(name) || name in (self.signals ?? {}))
      this.report(
        fn.id,
        `Every ${self.type} already has \`${fn.name}\`, so a function can't have that name. Pick a different one, and call \`this.${name}\` from it.`,
      );
  }

  private visible(): VisibleVariable[] {
    const seen = new Set<string>();
    const result: VisibleVariable[] = [];
    for (let i = this.scopes.length - 1; i >= 0; i--) {
      for (const [name, binding] of this.scopes[i]!) {
        if (seen.has(name)) continue;
        seen.add(name);
        result.push({ name, ...binding });
      }
    }
    return result;
  }

  private lookup(name: string): Binding | undefined {
    for (let i = this.scopes.length - 1; i >= 0; i--) {
      const binding = this.scopes[i]!.get(name);
      if (binding) return binding;
    }
  }

  private checkExtension(
    nodeId: string,
    use: { extension: string; block: string; fields: ExtensionFields; args?: Expr[] },
    kinds: BlockKind[],
  ) {
    const found = findBlock(use.extension, use.block);
    if (!found) {
      this.report(
        nodeId,
        findExtension(use.extension)
          ? `This block is no longer in ${findExtension(use.extension)?.version ? `v${findExtension(use.extension)?.version}` : "this version"} of ${use.extension} (${findExtension(use.extension)!.name}).`
          : `This block needs the \`${use.extension}\` extension. Add it from Extensions.`,
      );
      for (const arg of use.args ?? []) this.checkExpr(arg);
      return undefined;
    }
    if (!kinds.includes(found.block.kind)) {
      this.report(nodeId, `This ${found.block.kind} block can't go here.`);
      return undefined;
    }
    if (this.scene.server && !found.block.server)
      this.report(nodeId, "This block doesn't work in a script that runs on the server.");
    const problem = found.behavior.check?.(use.fields);
    if (problem) this.report(nodeId, problem);
    const params = Object.entries(found.block.args ?? {});
    (use.args ?? []).forEach((arg, i) => {
      const [name, param] = params[i] ?? [];
      const type = this.checkExpr(arg);
      if (!param) return;
      this.expectType(arg, type, param.type, `\`${name!.toLowerCase()}\``);
      if (param.options)
        this.want(arg, { kind: "options", name: name!.toLowerCase(), options: param.options });
    });
    return found;
  }

  private checkSceneName(id: string, scene: string, empty: string) {
    if (!scene) this.report(id, empty);
    else if (
      this.scene.scenes &&
      !this.scene.scenes.includes(scene) &&
      !this.scene.prefabs?.includes(scene)
    )
      this.report(id, `There's no scene named \`${scene}\`.`);
  }

  // Text writes a space as `_`, and reading it back gives every `_` name the spaced spelling.
  private checkSpellings() {
    const flagged = new Set(this.diagnostics.map((d) => d.nodeId));
    const first = new Map<string, { id: string; name: string }>();
    for (const entry of this.named) {
      const code = codeName(entry.name);
      const seen = first.get(code);
      if (!seen) first.set(code, entry);
      else if (seen.name !== entry.name && !flagged.has(seen.id) && !flagged.has(entry.id))
        this.report(
          entry.id,
          `\`${entry.name}\` and \`${seen.name}\` are the same name in code. Pick a different name.`,
        );
    }
  }

  private report(nodeId: string, message: string) {
    this.diagnostics.push({ nodeId, message });
  }

  private findAsyncFunctions(): Set<string> {
    const result = new Set<string>();
    const all = [
      ...this.program.functions.map((fn) => ({ key: fn.name, body: fn.body })),
      ...(this.program.classes ?? []).flatMap((decl) =>
        decl.members.flatMap((m) =>
          m.kind === "method" ? [{ key: methodKey(m.name), body: m.body }] : [],
        ),
      ),
    ];
    let changed = true;
    while (changed) {
      changed = false;
      for (const { key, body } of all) {
        if (result.has(key)) continue;
        if (pauses(body, result)) {
          result.add(key);
          changed = true;
        }
      }
    }
    return result;
  }
}

function listOf(names: string[]): string {
  const quoted = names.map((n) => `\`${n}\``);
  return quoted.length <= 1
    ? (quoted[0] ?? "")
    : `${quoted.slice(0, -1).join(", ")} and ${quoted[quoted.length - 1]}`;
}

function holdsObjects(type: Type): boolean {
  if (type.kind === "instance") return true;
  if (type.kind === "list") return holdsObjects(type.element);
  if (type.kind === "union") return type.options.some(holdsObjects);
  return false;
}

function paramScope(params: Param[]): Scope {
  return new Map(params.map((p) => [p.name, { type: p.type, constant: false }]));
}

function sameSignature(a: MethodDecl, b: MethodDecl): boolean {
  return (
    sameTypeOf(a.returns, b.returns) &&
    a.params.length === b.params.length &&
    a.params.every((p, i) => sameTypeOf(p.type, b.params[i]!.type))
  );
}

const sameTypeOf = (a: Type, b: Type) => assignable(a, b) && assignable(b, a);

function assigns(body: Stmt[], name: string): boolean {
  return body.some((stmt) => {
    if (stmt.kind === "setField") return stmt.target.kind === "this" && stmt.name === name;
    if (stmt.kind === "if") return assigns(stmt.thenBody, name) && assigns(stmt.elseBody, name);
    return false;
  });
}

function definitelyReturns(body: Stmt[]): boolean {
  return body.some((stmt) => {
    if (stmt.kind === "return") return true;
    if (stmt.kind === "forever") return !breaksOut(stmt.body);
    if (stmt.kind === "if")
      return definitelyReturns(stmt.thenBody) && definitelyReturns(stmt.elseBody);
    return false;
  });
}

export function pauses(body: Stmt[], asyncFunctions: Set<string>): boolean {
  return [...walkStmts(enabledBody(body))].some(
    (node) =>
      node.kind === "forever" ||
      (node.kind === "tween" && node.wait) ||
      (node.kind === "playSound" && node.wait) ||
      (node.kind === "extension" &&
        "args" in node &&
        findBlock(node.extension, node.block)?.block.async === true) ||
      (node.kind === "call" &&
        (asyncFunctions.has(node.name) || builtins[node.name]?.async === true)) ||
      ((node.kind === "method" || node.kind === "staticCall") &&
        asyncFunctions.has(methodKey(node.name))),
  );
}

const isLiteral = (expr: Expr) => expr.kind === "number" || expr.kind === "text";

type Call = Extract<Expr, { kind: "call" | "method" | "staticCall" }>;

function pausingCalls(expr: Expr, asyncFunctions: Set<string>): Call[] {
  return [...walkExpr(expr)].filter(
    (node): node is Call =>
      (node.kind === "call" && (asyncFunctions.has(node.name) || !!builtins[node.name]?.async)) ||
      ((node.kind === "method" || node.kind === "staticCall") &&
        asyncFunctions.has(methodKey(node.name))),
  );
}

export function bodiesOf(program: Program): Stmt[][] {
  return [
    ...program.functions.map((f) => f.body),
    ...program.scripts.map((s) => s.body),
    ...(program.classes ?? []).flatMap((c) =>
      c.members.flatMap((m) => (m.kind === "field" ? [] : [m.body])),
    ),
  ];
}

export function* walkStmts(body: Stmt[]): Generator<Stmt | Expr> {
  for (const stmt of body) {
    yield stmt;
    switch (stmt.kind) {
      case "let":
      case "set":
        yield* walkExpr(stmt.value);
        break;
      case "setField":
        yield* walkExpr(stmt.target);
        yield* walkExpr(stmt.value);
        break;
      case "setIndex":
        yield* walkExpr(stmt.target);
        yield* walkExpr(stmt.index);
        yield* walkExpr(stmt.value);
        break;
      case "setProp":
      case "setStatic":
        yield* walkExpr(stmt.value);
        break;
      case "super":
        for (const arg of stmt.args) yield* walkExpr(arg);
        break;
      case "expr":
        yield* walkExpr(stmt.expr);
        break;
      case "if":
        yield* walkExpr(stmt.condition);
        yield* walkStmts(stmt.thenBody);
        yield* walkStmts(stmt.elseBody);
        break;
      case "while":
        yield* walkExpr(stmt.condition);
        yield* walkStmts(stmt.body);
        break;
      case "repeat":
        yield* walkExpr(stmt.times);
        yield* walkStmts(stmt.body);
        break;
      case "count":
        yield* walkExpr(stmt.from);
        yield* walkExpr(stmt.to);
        yield* walkStmts(stmt.body);
        break;
      case "forEach":
        yield* walkExpr(stmt.list);
        yield* walkStmts(stmt.body);
        break;
      case "forever":
        yield* walkStmts(stmt.body);
        break;
      case "extension":
        for (const arg of stmt.args) yield* walkExpr(arg);
        yield* walkStmts(stmt.body);
        if (stmt.catchBody) yield* walkStmts(stmt.catchBody);
        break;
      case "return":
        if (stmt.value) yield* walkExpr(stmt.value);
        break;
      case "changeScene":
        if (stmt.to) yield* walkExpr(stmt.to);
        break;
      case "switchSubscene":
        yield* walkExpr(stmt.to);
        break;
      case "playSound":
      case "stopSound":
        yield* walkExpr(stmt.sound);
        break;
      case "spawn":
        yield* walkExpr(stmt.x);
        yield* walkExpr(stmt.y);
        for (const { value } of stmt.values ?? []) yield* walkExpr(value);
        break;
      case "spawnIn":
        for (const { value } of stmt.values ?? []) yield* walkExpr(value);
        break;
      case "nodeCall":
        for (const arg of stmt.args ?? []) yield* walkExpr(arg);
        break;
      case "tween":
        yield* walkExpr(stmt.to);
        yield* walkExpr(stmt.seconds);
        break;
    }
  }
}

export function* walkExpr(expr: Expr): Generator<Expr> {
  yield expr;
  switch (expr.kind) {
    case "binary":
      yield* walkExpr(expr.left);
      yield* walkExpr(expr.right);
      break;
    case "unary":
      yield* walkExpr(expr.operand);
      break;
    case "conditional":
      yield* walkExpr(expr.condition);
      yield* walkExpr(expr.then);
      yield* walkExpr(expr.otherwise);
      break;
    case "call":
    case "new":
    case "staticCall":
      for (const arg of expr.args) yield* walkExpr(arg);
      break;
    case "method":
      yield* walkExpr(expr.target);
      for (const arg of expr.args) yield* walkExpr(arg);
      break;
    case "list":
      for (const item of expr.items) yield* walkExpr(item);
      break;
    case "record":
      for (const field of expr.fields) yield* walkExpr(field.value);
      break;
    case "field":
      yield* walkExpr(expr.target);
      break;
    case "index":
      yield* walkExpr(expr.target);
      yield* walkExpr(expr.index);
      break;
    case "extension":
      for (const arg of expr.args) yield* walkExpr(arg);
      break;
    case "isA":
      yield* walkExpr(expr.node);
      break;
  }
}

/** Not what every JavaScript object has, like `constructor`, which isn't a property of a node. */
const own = <T>(record: Record<string, T> | undefined, name: string): T | undefined =>
  record && Object.hasOwn(record, name) ? record[name] : undefined;

function blockName(text: string) {
  return text.replace(/\[[A-Z0-9_]+\]/g, "…").trim();
}
