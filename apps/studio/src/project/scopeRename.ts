import {
  check,
  codeName,
  eventParams,
  identifierOf,
  SELF,
  type ClassDecl,
  type Expr,
  type LetStmt,
  type Param,
  type Program,
  type Stmt,
  type Type,
} from "@sprocket/lang";
import {
  allScripts,
  attachedTo,
  autoloads,
  baseScriptsFor,
  fileNode,
  findScene,
  isBaseId,
  scopeOf,
  scriptPropName,
  scriptsOf,
  specOf,
  updateScript,
  type Project,
  type SceneNode,
  type ScriptRef,
} from "./model.ts";
import { mapProgram, renamePropRefs } from "./refactor.ts";

const lone = (body: Stmt[]): Program => ({
  records: [],
  globals: [],
  functions: [],
  scripts: [{ id: "", event: { kind: "started" }, body }],
});

/** A variable's uses in these blocks, renamed up to where another of its name hides it. */
function renameUses(body: Stmt[], from: string, to: string): Stmt[] {
  return mapProgram(lone(body), {
    variable: (v, shadowed) => (v.name === from && !shadowed.has(from) ? { ...v, name: to } : v),
    stmt: (s, shadowed) =>
      s.kind === "set" && s.name === from && !shadowed.has(from) ? { ...s, name: to } : s,
  }).scripts[0]!.body;
}

function visit(body: Stmt[], seen: { stmt?: (s: Stmt) => void; expr?: (e: Expr) => void }) {
  mapProgram(lone(body), {
    stmt: (s) => (seen.stmt?.(s), s),
    expr: (e) => (seen.expr?.(e), e),
  });
}

export interface Unit {
  id: string;
  params: Param[];
  body: Stmt[];
}

/** Every function, script, method and constructor: the places a local or a param lives. */
export function unitsOf(program: Program): Unit[] {
  return [
    ...program.functions,
    ...program.scripts.map((s) => ({ id: s.id, params: eventParams(s.event), body: s.body })),
    ...(program.classes ?? []).flatMap((c) =>
      c.members.flatMap((m) => (m.kind === "field" ? [] : [m])),
    ),
  ];
}

/** The locals (lets inside blocks, and for-each items) of a unit. */
export function localsOf(unit: Unit): { id: string; name: string }[] {
  const found: { id: string; name: string }[] = [];
  visit(unit.body, {
    stmt: (s) => {
      if (s.kind === "let") found.push({ id: s.id, name: s.name });
      else if (s.kind === "forEach" || s.kind === "count") found.push({ id: s.id, name: s.item });
    },
  });
  return found;
}

/** Every name a new local or param name in this unit could be confused with. */
export function namesNear(program: Program, unit: Unit): string[] {
  const names = [
    ...unit.params.map((p) => p.name),
    ...program.globals.map((g) => g.name),
    ...(program.stores ?? []).map((s) => s.name),
    ...program.functions.map((f) => f.name),
    ...program.records.map((r) => r.name),
    ...(program.classes ?? []).map((c) => c.name),
  ];
  visit(unit.body, {
    stmt: (s) => {
      if (s.kind === "let" || s.kind === "set") names.push(s.name);
      else if (s.kind === "forEach" || s.kind === "count") names.push(s.item);
    },
    expr: (e) => {
      if (e.kind === "var" || e.kind === "call") names.push(e.name);
    },
  });
  return names;
}

function mapBodies(program: Program, f: (body: Stmt[]) => Stmt[]): Program {
  const nested = mapProgram(program, {
    stmt: (s) => {
      switch (s.kind) {
        case "if":
          return { ...s, thenBody: f(s.thenBody), elseBody: f(s.elseBody) };
        case "while":
        case "repeat":
        case "count":
        case "forEach":
        case "forever":
          return { ...s, body: f(s.body) };
        case "extension":
          return { ...s, body: f(s.body), ...(s.catchBody && { catchBody: f(s.catchBody) }) };
        default:
          return s;
      }
    },
  });
  return {
    ...nested,
    functions: nested.functions.map((fn) => ({ ...fn, body: f(fn.body) })),
    scripts: nested.scripts.map((s) => ({ ...s, body: f(s.body) })),
    ...(nested.classes && {
      classes: nested.classes.map((c) => ({
        ...c,
        members: c.members.map((m) => (m.kind === "field" ? m : { ...m, body: f(m.body) })),
      })),
    }),
  };
}

/** Renames a local (a let inside blocks, or a for-each item) and the uses it reaches. */
export function renameLocal(program: Program, id: string, to: string): Program {
  const renamed = mapBodies(program, (body) => {
    const i = body.findIndex((s) => s.kind === "let" && s.id === id);
    if (i < 0) return body;
    const decl = body[i] as LetStmt;
    return [
      ...body.slice(0, i),
      { ...decl, name: to },
      ...renameUses(body.slice(i + 1), decl.name, to),
    ];
  });
  return mapProgram(renamed, {
    stmt: (s) =>
      (s.kind === "forEach" || s.kind === "count") && s.id === id
        ? { ...s, item: to, body: renameUses(s.body, s.item, to) }
        : s,
  });
}

/** Renames a function's, method's or constructor's param, and its uses in the body. */
export function renameParam(program: Program, ownerId: string, index: number, to: string): Program {
  const rename = <T extends { id: string; params: Param[]; body: Stmt[] }>(d: T): T => {
    const from = d.params[index]?.name;
    if (d.id !== ownerId || from === undefined) return d;
    return {
      ...d,
      params: d.params.map((p, i) => (i === index ? { ...p, name: to } : p)),
      body: renameUses(d.body, from, to),
    };
  };
  return {
    ...program,
    functions: program.functions.map(rename),
    ...(program.classes && {
      classes: program.classes.map((c) => ({
        ...c,
        members: c.members.map((m) => (m.kind === "field" ? m : rename(m))),
      })),
    }),
  };
}

function renameInType(type: Type, from: string, to: string): Type {
  switch (type.kind) {
    case "instance":
      return type.name === from ? { ...type, name: to } : type;
    case "list":
      return { ...type, element: renameInType(type.element, from, to) };
    case "union":
      return { ...type, options: type.options.map((t) => renameInType(t, from, to)) };
    case "store":
      return { ...type, value: renameInType(type.value, from, to) };
    default:
      return type;
  }
}

/** Renames a class, what extends it, its type everywhere, and every `new` and static use. */
export function renameClass(program: Program, from: string, to: string): Program {
  const out = mapProgram(program, {
    type: (t) => renameInType(t, from, to),
    expr: (e) => {
      if (e.kind === "new" && e.name === from) return { ...e, name: to };
      if ((e.kind === "static" || e.kind === "staticCall") && e.className === from)
        return { ...e, className: to };
      return e;
    },
    stmt: (s) => (s.kind === "setStatic" && s.className === from ? { ...s, className: to } : s),
  });
  return {
    ...out,
    ...(out.classes && {
      classes: out.classes.map((c) => ({
        ...c,
        ...(c.name === from && { name: to }),
        ...(c.extends === from && { extends: to }),
      })),
    }),
  };
}

function ancestorsOf(decl: ClassDecl, classes: readonly ClassDecl[]): ClassDecl[] {
  const found: ClassDecl[] = [];
  let parent = classes.find((c) => c.name === decl.extends);
  while (parent && !found.includes(parent) && parent !== decl) {
    found.push(parent);
    const of: ClassDecl = parent;
    parent = classes.find((c) => c.name === of.extends);
  }
  return found;
}

/**
 * The classes sharing a member: the highest one that declares it and everything below it, so
 * overrides keep overriding.
 */
export function memberFamily(program: Program, memberId: string) {
  const classes = program.classes ?? [];
  const owner = classes.find((c) => c.members.some((m) => m.id === memberId));
  const member = owner?.members.find((m) => m.id === memberId);
  if (!owner || !member || member.kind === "constructor") return undefined;
  const name = member.name;
  const declares = (c: ClassDecl) =>
    c.members.some((m) => m.kind !== "constructor" && m.name === name);
  let top = owner;
  for (const a of ancestorsOf(owner, classes)) if (declares(a)) top = a;
  const family = new Set([top.name]);
  for (let grew = true; grew;) {
    grew = false;
    for (const c of classes)
      if (c.extends && family.has(c.extends) && !family.has(c.name)) {
        family.add(c.name);
        grew = true;
      }
  }
  // A new name can't be one the family has, or gets from above.
  const taken = classes
    .filter((c) => family.has(c.name) || ancestorsOf(top, classes).includes(c))
    .flatMap((c) => c.members.flatMap((m) => (m.kind === "constructor" ? [] : [m.name])));
  return { name, family, taken };
}

/** Renames a class's field or method, its overrides, and every use, which the checker's types say. */
export function renameMember(
  program: Program,
  memberId: string,
  to: string,
  typesById: ReadonlyMap<string, Type>,
): Program {
  const found = memberFamily(program, memberId);
  if (!found) return program;
  const { name: from, family } = found;
  const ours = (target: Expr) => {
    const t = typesById.get(target.id);
    return t?.kind === "instance" && family.has(t.name);
  };
  const out = mapProgram(program, {
    expr: (e) => {
      if ((e.kind === "field" || e.kind === "method") && e.name === from && ours(e.target))
        return { ...e, name: to };
      if (
        (e.kind === "static" || e.kind === "staticCall") &&
        e.name === from &&
        family.has(e.className)
      )
        return { ...e, name: to };
      return e;
    },
    stmt: (s) => {
      if (s.kind === "setField" && s.name === from && ours(s.target)) return { ...s, name: to };
      if (s.kind === "setStatic" && s.name === from && family.has(s.className))
        return { ...s, name: to };
      return s;
    },
  });
  return {
    ...out,
    classes: (out.classes ?? []).map((c) =>
      family.has(c.name)
        ? {
            ...c,
            members: c.members.map((m) =>
              m.kind !== "constructor" && m.name === from ? { ...m, name: to } : m,
            ),
          }
        : c,
    ),
  };
}

export type Renames = readonly (readonly [from: string, to: string])[];

/** The public variables that have another name than before. */
export const renamedPublic = (before: Program, after: Program): Renames =>
  after.globals.flatMap((g) => {
    const old = g.public && before.globals.find((o) => o.id === g.id);
    return old && old.name !== g.name ? [[old.name, g.name] as const] : [];
  });

/** Follows a prefab's renamed public variables: `spawn` calls that set them, and copies a signal hands over. */
export function renameForCopies(project: Project, scriptId: string, renames: Renames): Project {
  const scenes = new Set(
    project.scenes
      .filter((s) => s.root && scriptsOf(project, s.root).some((f) => f.id === scriptId))
      .map((s) => s.name),
  );
  if (!scenes.size || !renames.length) return project;
  const moved = new Map(renames.map(([from, to]) => [codeName(from), to]));
  const copies = new Set([...scenes].map(identifierOf));
  let next = project;
  for (const { script } of allScripts(project)) {
    const { program } = script;
    const classes = new Set(program.classes?.map((c) => c.name));
    const isCopy = (t: Type | undefined) =>
      t?.kind === "instance" && copies.has(t.name) && !classes.has(t.name);
    const typesById = unitsOf(program).some((u) => u.params.some((p) => isCopy(p.type)))
      ? check(program).types
      : undefined;
    let changed = false;
    const renamed = (name: string) => {
      const to = moved.get(codeName(name));
      if (to !== undefined) changed = true;
      return to ?? name;
    };
    const mapped = mapProgram(program, {
      expr: (e) =>
        e.kind === "field" && isCopy(typesById?.get(e.target.id))
          ? { ...e, name: renamed(e.name) }
          : e,
      stmt: (s) => {
        if ((s.kind === "spawn" || s.kind === "spawnIn") && s.values && scenes.has(s.scene))
          return { ...s, values: s.values.map((v) => ({ ...v, name: renamed(v.name) })) };
        return s.kind === "setField" && isCopy(typesById?.get(s.target.id))
          ? { ...s, name: renamed(s.name) }
          : s;
      },
    });
    if (!changed) continue;
    next = updateScript(next, script.id, (s) => ({ ...s, program: mapped }));
  }
  return next;
}

/** The nodes a script can name, by name, for each node it's on. `self` is the node it's on. */
export function nodesSeen(project: Project, { script, file, node }: ScriptRef) {
  const homes = file ? attachedTo(project, file.id) : [];
  const own: Map<string, SceneNode>[] = homes.map(({ scene, node: self }) => {
    const { seen } = scopeOf(project, scene, self);
    return new Map([...seen.map((n) => [n.name, n] as const), [SELF, self]]);
  });
  if (!own.length) own.push(new Map(isBaseId(node.id) ? [] : [[SELF, node]]));
  for (const seen of own)
    for (const other of autoloads(project))
      if (other.id !== script.id && !seen.has(other.name)) seen.set(other.name, fileNode(other));
  return own;
}

/** The scripts a node runs: its prefab's, its own, then its type's. */
export function scriptsRunOn(project: Project, node: SceneNode) {
  const from = node.instance ? findScene(project, node.instance)?.root : undefined;
  return [
    ...(from ? scriptsOf(project, from) : []),
    ...scriptsOf(project, node),
    ...baseScriptsFor(project, node.type).map((ref) => ref.script),
  ];
}

/** Whether a node's own property hides a script variable of that name from other scripts. */
export const hasOwnProp = (node: SceneNode, name: string) =>
  specOf(node).props.some((p) => p.name === name || scriptPropName(p.name) === name);

/** Follows a script's renamed public variables where other scripts read or set them on a node, like `Stats.score`. */
export function renameForReaders(project: Project, scriptId: string, renames: Renames): Project {
  const moved = new Map(renames);
  let next = project;
  for (const ref of allScripts(project)) {
    const seen = nodesSeen(project, ref);
    let changed = false;
    const program = renamePropRefs(ref.script.program, (name, prop) => {
      const to = moved.get(prop);
      if (to === undefined) return undefined;
      const ours = seen.some((nodes) => {
        const node = nodes.get(name);
        return (
          !!node &&
          !hasOwnProp(node, prop) &&
          scriptsRunOn(project, node).some((s) => s.id === scriptId)
        );
      });
      if (ours) changed = true;
      return ours ? to : undefined;
    });
    if (!changed) continue;
    next = updateScript(next, ref.script.id, (s) => ({ ...s, program }));
  }
  return next;
}
