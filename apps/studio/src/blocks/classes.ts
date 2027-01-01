import {
  describeType,
  modifiersOf,
  types,
  type ClassDecl,
  type FieldDecl,
  type MethodDecl,
  type Param,
  type Program,
  type Type,
  type VisibleVariable,
} from "@sprocket/lang";
import type { Completion } from "./completion.ts";
import { blockDoc } from "./descriptions.ts";
import { HOLE, lineage, menuFor, type BlockState, type ConnectionState } from "./serialize.ts";

export interface InClass {
  name: string;
  static: boolean;
  inConstructor: boolean;
}

type Member = FieldDecl | MethodDecl;
type Add = (
  c: Omit<Completion, "detail" | "tier"> & { detail?: string; tier?: Completion["tier"] },
) => void;

const hole = (): ConnectionState => ({ shadow: { type: HOLE } });
export const slotFor = (type: Type | undefined): ConnectionState =>
  type?.kind === "number"
    ? { shadow: { type: "sp_number", fields: { NUM: 0 } } }
    : type?.kind === "color"
      ? { shadow: { type: "sp_color", fields: { COLOR: "#000000" } } }
      : type?.kind === "text"
        ? { shadow: { type: "sp_text", fields: { TEXT: "" } } }
        : (menuFor(type) ?? hole());
const filled = (block: BlockState): ConnectionState => ({ shadow: { type: HOLE }, block });
const THIS: BlockState = { type: "sp_this" };
const PARENT: BlockState = { type: "sp_parent" };
const varBlock = (name: string): BlockState => ({ type: "sp_var", fields: { NAME: name } });

function args(params: Param[]) {
  return {
    extraState: { arity: params.length },
    inputs: Object.fromEntries(params.map((p, i) => [`ARG${i}`, slotFor(p.type)])),
  };
}

const paramList = (params: Param[]) => params.map((p) => p.name).join(", ");

function membersOf(classes: ClassDecl[], className: string, isStatic: boolean) {
  const seen = new Set<string>();
  const out: { member: Member; owner: ClassDecl }[] = [];
  for (const owner of lineage(classes, className))
    for (const member of owner.members) {
      if (member.kind === "constructor" || member.static !== isStatic || seen.has(member.name))
        continue;
      seen.add(member.name);
      out.push({ member, owner });
    }
  return out;
}

function canUse(classes: ClassDecl[], member: Member, owner: ClassDecl, here?: InClass) {
  if (member.access === "public") return true;
  if (!here) return false;
  if (member.access === "private") return here.name === owner.name;
  return lineage(classes, here.name).includes(owner);
}

function constructorParams(classes: ClassDecl[], name: string): Param[] {
  for (const decl of lineage(classes, name)) {
    const found = decl.members.find((m) => m.kind === "constructor");
    if (found) return found.params;
  }
  return [];
}

function objectEntries(
  program: Program,
  className: string,
  target: { label: string; block: () => BlockState },
  here: InClass | undefined,
  statement: boolean,
  accepts: (type: Type) => boolean,
  add: Add,
  methodsOnly = false,
) {
  const classes = program.classes ?? [];
  for (const { member, owner } of membersOf(classes, className, false)) {
    if (!canUse(classes, member, owner, here)) continue;
    if (methodsOnly && (member.kind === "field" || member.abstract)) continue;
    const where = `${target.label}.${member.name}`;
    if (member.kind === "field") {
      if (statement)
        add({
          key: `class:use:set:${where}`,
          label: `set ${where} to ()`,
          detail: describeType(member.type),
          doc: `Change the \`${member.name}\` field of ${target.label}.`,
          category: "variable",
          tier: 0,
          block: {
            type: "sp_set_field",
            fields: { NAME: member.name },
            inputs: { TARGET: filled(target.block()), VALUE: slotFor(member.type) },
          },
        });
      else if (accepts(member.type))
        add({
          key: `class:use:field:${where}`,
          label: where,
          detail: describeType(member.type),
          doc: `The \`${member.name}\` field of ${target.label}.`,
          category: "variable",
          tier: 0,
          block: {
            type: "sp_field",
            fields: { NAME: member.name },
            inputs: { TARGET: filled(target.block()) },
          },
        });
      continue;
    }
    const returns = member.returns.kind !== "void";
    if (!statement && (!returns || !accepts(member.returns))) continue;
    add({
      key: `class:use:call:${where}`,
      label: `${where}(${paramList(member.params)})`,
      detail: returns ? describeType(member.returns) : "statement",
      doc: `Run the \`${member.name}\` method of ${target.label}.`,
      category: "function",
      tier: 0,
      block: {
        type: statement ? "sp_method_call" : "sp_method_value",
        fields: { METHOD: member.name },
        ...args(member.params),
        inputs: { TARGET: filled(target.block()), ...args(member.params).inputs },
      },
    });
  }
}

function staticEntries(
  program: Program,
  decl: ClassDecl,
  here: InClass | undefined,
  statement: boolean,
  accepts: (type: Type) => boolean,
  add: Add,
) {
  const classes = program.classes ?? [];
  for (const { member, owner } of membersOf(classes, decl.name, true)) {
    if (!canUse(classes, member, owner, here)) continue;
    const where = `${decl.name}.${member.name}`;
    const fields = { CLASS: decl.name };
    if (member.kind === "field") {
      if (statement)
        add({
          key: `class:use:set:${where}`,
          label: `set ${where} to ()`,
          detail: describeType(member.type),
          doc: blockDoc("sp_set_static"),
          category: "variable",
          tier: 1,
          block: {
            type: "sp_set_static",
            fields: { ...fields, NAME: member.name },
            inputs: { VALUE: slotFor(member.type) },
          },
        });
      else if (accepts(member.type))
        add({
          key: `class:use:field:${where}`,
          label: where,
          detail: describeType(member.type),
          doc: blockDoc("sp_static_field"),
          category: "variable",
          tier: 1,
          block: { type: "sp_static_field", fields: { ...fields, NAME: member.name } },
        });
      continue;
    }
    const returns = member.returns.kind !== "void";
    if (!statement && (!returns || !accepts(member.returns))) continue;
    add({
      key: `class:use:call:${where}`,
      label: `${where}(${paramList(member.params)})`,
      detail: returns ? describeType(member.returns) : "statement",
      doc: `A static method of \`${decl.name}\`.`,
      category: "function",
      tier: 1,
      block: {
        type: statement ? "sp_static_call" : "sp_static_value",
        fields: { ...fields, METHOD: member.name },
        ...args(member.params),
      },
    });
  }
}

function collect(
  program: Program,
  scope: VisibleVariable[],
  here: InClass | undefined,
  statement: boolean,
  accepts: (type: Type) => boolean,
): Completion[] {
  const out: Completion[] = [];
  const add: Add = (c) => out.push({ detail: "statement", tier: 1, ...c });
  if (here && !here.static)
    objectEntries(
      program,
      here.name,
      { label: "this", block: () => THIS },
      here,
      statement,
      accepts,
      add,
    );
  const parent = here && program.classes?.find((c) => c.name === here.name)?.extends;
  if (parent && !here.static)
    objectEntries(
      program,
      parent,
      { label: "super", block: () => PARENT },
      here,
      statement,
      accepts,
      add,
      true,
    );
  for (const v of scope)
    if (v.type.kind === "instance")
      objectEntries(
        program,
        v.type.name,
        { label: v.name, block: () => varBlock(v.name) },
        here,
        statement,
        accepts,
        add,
      );
  for (const decl of program.classes ?? [])
    staticEntries(program, decl, here, statement, accepts, add);
  return out;
}

export function classValues(
  program: Program,
  scope: VisibleVariable[],
  accepts: (type: Type) => boolean,
  here?: InClass,
): Completion[] {
  const out = collect(program, scope, here, false, accepts);
  if (here && !here.static && accepts(types.instance(here.name)))
    out.push({
      key: "class:use:this",
      label: "this",
      detail: here.name,
      doc: blockDoc("sp_this"),
      category: "variable",
      tier: 0,
      block: THIS,
    });
  for (const decl of program.classes ?? []) {
    if (decl.abstract || !accepts(types.instance(decl.name))) continue;
    const params = constructorParams(program.classes ?? [], decl.name);
    out.push({
      key: `class:make:new:${decl.name}`,
      label: `new ${decl.name}(${paramList(params)})`,
      detail: decl.name,
      doc: blockDoc("sp_new"),
      category: "function",
      tier: 1,
      block: { type: "sp_new", fields: { CLASS: decl.name }, ...args(params) },
    });
  }
  return out;
}

export function classStatements(
  program: Program,
  scope: VisibleVariable[],
  here?: InClass,
): Completion[] {
  const out = collect(program, scope, here, true, () => true);
  const parent = here?.inConstructor && program.classes?.find((c) => c.name === here.name)?.extends;
  if (parent) {
    const params = constructorParams(program.classes ?? [], parent);
    out.push({
      key: "class:use:super",
      label: `super(${paramList(params)})`,
      detail: "statement",
      doc: `Run \`${parent}\`'s constructor. It comes first in this constructor.`,
      category: "function",
      tier: 0,
      block: { type: "sp_super", ...args(params) },
    });
  }
  return out;
}

export function classMembers(decl: ClassDecl): Completion[] {
  const out: Completion[] = [];
  const free = (base: string) => {
    const taken = new Set(decl.members.map((m) => (m.kind === "constructor" ? "" : m.name)));
    let name = base;
    for (let n = 2; taken.has(name); n++) name = `${base}${n}`;
    return name;
  };
  for (const scope of ["", " static"]) {
    const modifiers = `public${scope}`;
    out.push({
      key: `class:member:field${scope}`,
      label: `${modifiers} field`,
      detail: "member",
      doc: blockDoc(scope ? "sp_class_field_static" : "sp_class_field"),
      category: "variable",
      tier: 0,
      block: {
        type: "sp_class_field",
        fields: { MODIFIERS: modifiers, NAME: free("value"), TYPE: JSON.stringify(types.number) },
        inputs: { VALUE: slotFor(types.number) },
      },
    });
    out.push({
      key: `class:member:method${scope}`,
      label: `${modifiers} method`,
      detail: "member",
      doc: blockDoc(scope ? "sp_method_static" : "sp_method"),
      category: "function",
      tier: 0,
      block: {
        type: "sp_method",
        fields: { MODIFIERS: modifiers, NAME: free("doSomething") },
        extraState: { params: [], returns: types.void },
      },
    });
  }
  if (decl.abstract)
    out.push({
      key: "class:member:method abstract",
      label: "public abstract method",
      detail: "member",
      doc: blockDoc("sp_method_abstract"),
      category: "function",
      tier: 0,
      block: {
        type: "sp_method",
        fields: { MODIFIERS: "public", NAME: free("doSomething") },
        extraState: { params: [], returns: types.void, abstract: true },
      },
    });
  if (!decl.members.some((m) => m.kind === "constructor"))
    out.push({
      key: "class:member:constructor",
      label: "constructor",
      detail: "member",
      doc: blockDoc("sp_constructor"),
      category: "function",
      tier: 0,
      block: { type: "sp_constructor", extraState: { params: [], returns: types.void } },
    });
  return out;
}

export function classTop(program: Program): Completion {
  const taken = new Set([...program.records, ...(program.classes ?? [])].map((d) => d.name));
  let name = "Thing";
  for (let n = 2; taken.has(name); n++) name = `Thing${n}`;
  return {
    key: "class:make:class",
    label: "class",
    detail: "class",
    keywords: ["make a class", "new class", "object", "oop"],
    doc: blockDoc("sp_class"),
    category: "function",
    tier: 2,
    block: { type: "sp_class", fields: { NAME: name }, extraState: {} },
  };
}

export function memberSignature(member: Member): string {
  const head = `${modifiersOf(member)} ${member.name}`;
  return member.kind === "field"
    ? `${head}: ${describeType(member.type)}`
    : `${head}(${paramList(member.params)})`;
}
