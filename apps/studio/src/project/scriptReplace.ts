import {
  check,
  findBlock,
  NAME,
  nameCollides,
  type ExtensionFields,
  type Program,
  type ScriptEvent,
  type Stmt,
} from "@sprocket/lang";
import {
  allNodes,
  allScripts,
  findNode,
  updateNode,
  updateScene,
  updateScript,
  type Project,
  type SceneNode,
} from "./model.ts";
import { matchName, numberFrom, replaceName, replaceText } from "./propSearch.ts";
import { mapProgram, renameVariable, saveFunction, saveRecord } from "./refactor.ts";
import {
  localsOf,
  memberFamily,
  namesNear,
  renameForCopies,
  renameForReaders,
  renameClass,
  renameLocal,
  renameMember,
  renameParam,
  type Renames,
  unitsOf,
} from "./scopeRename.ts";

export interface ScriptReplace {
  pattern: RegExp;
  replacement: string;
  regex?: boolean;
  /** Only this script. */
  scriptId?: string;
  /** Only what's on this line's block: the id of a statement, shared variable, function or record. */
  ownerId?: string;
}

const matches = (text: string, pattern: RegExp) => {
  pattern.lastIndex = 0;
  return !!pattern.exec(text)?.[0];
};

// A block's own values, not the blocks inside it.
function ownExprIds(program: Program, id: string): Set<string> {
  let found: Stmt | undefined;
  mapProgram(program, {
    stmt: (s) => {
      if (s.id === id) found = s;
      return s;
    },
  });
  const ids = new Set<string>();
  if (!found) return ids;
  const lone: Record<string, unknown> = { ...found };
  for (const key of ["body", "thenBody", "elseBody", "catchBody"]) if (key in lone) lone[key] = [];
  mapProgram(
    {
      records: [],
      globals: [],
      functions: [],
      scripts: [{ id: "", event: { kind: "started" }, body: [lone as Stmt] }],
    },
    {
      expr: (e) => {
        ids.add(e.id);
        return e;
      },
    },
  );
  return ids;
}

type ExtensionUse = { extension: string; block: string; fields: ExtensionFields };

/**
 * Replaces in text and number blocks, extension blocks' fields, comments and block notes, and
 * renames what's named (shared variables, functions, records, classes and their members, params
 * and locals) the way renaming it does. `skipped` counts matches whose new value isn't valid
 * there or is taken.
 */
export function replaceInProgram(
  program: Program,
  { pattern, replacement, regex = false, ownerId }: ScriptReplace,
): { program: Program; renamedFields: [string, string][]; skipped: number } {
  const owned = ownerId ? ownExprIds(program, ownerId) : null;
  let changed = false;
  let skipped = 0;
  const replaceFields = (use: ExtensionUse): ExtensionFields | undefined => {
    let fields = use.fields;
    const defs = findBlock(use.extension, use.block)?.block.fields;
    for (const [key, value] of Object.entries(use.fields)) {
      const text = String(value);
      if (!matches(text, pattern)) continue;
      const next = replaceText(text, pattern, replacement, regex);
      if (next === text) continue;
      const def = defs?.[key];
      let to: string | number | undefined;
      if (def?.type === "number") {
        const n = numberFrom(next);
        const fits = n !== undefined && !(n < (def.min ?? -Infinity) || n > (def.max ?? Infinity));
        to = fits ? n : undefined;
      } else if (def?.options) {
        to = def.options.find((o) => o.value === next || o.label === next)?.value;
      } else if (def) to = next;
      if (to === undefined) skipped++;
      else fields = { ...fields, [key]: to };
    }
    return fields === use.fields ? undefined : fields;
  };
  let out = mapProgram(program, {
    expr: (e) => {
      if (owned && !owned.has(e.id)) return e;
      if (e.kind === "extension") {
        const fields = replaceFields(e);
        if (!fields) return e;
        changed = true;
        return { ...e, fields };
      }
      if (e.kind === "text" && matches(e.value, pattern)) {
        const value = replaceText(e.value, pattern, replacement, regex);
        if (value === e.value) return e;
        changed = true;
        return { ...e, value };
      }
      if (e.kind === "number" && matches(String(e.value), pattern)) {
        const value = numberFrom(replaceText(String(e.value), pattern, replacement, regex));
        if (value === undefined) skipped++;
        if (value === undefined || value === e.value) return e;
        changed = true;
        return { ...e, value };
      }
      return e;
    },
    stmt: (s) => {
      if (s.kind === "extension" && (!ownerId || s.id === ownerId)) {
        const fields = replaceFields(s);
        if (!fields) return s;
        changed = true;
        return { ...s, fields };
      }
      if (s.kind !== "comment" || (ownerId && s.id !== ownerId) || !matches(s.text, pattern))
        return s;
      const text = replaceText(s.text, pattern, replacement, regex);
      if (text === s.text) return s;
      changed = true;
      return { ...s, text };
    },
  });
  if (program.notes) {
    const notes = { ...program.notes };
    for (const [id, note] of Object.entries(notes)) {
      if ((ownerId && id !== ownerId) || !matches(note, pattern)) continue;
      const next = replaceText(note, pattern, replacement, regex);
      if (next === note) continue;
      notes[id] = next;
      changed = true;
    }
    out = { ...out, notes };
  }
  const scripts = out.scripts.map((script) => {
    const { event } = script;
    if (event.kind !== "extension" || (ownerId && ownerId !== script.id)) return script;
    const fields = replaceFields(event);
    if (!fields) return script;
    changed = true;
    return { ...script, event: { ...event, fields } as ScriptEvent };
  });
  out = { ...out, scripts };
  if (!changed) out = program;

  const renamedFields: [string, string][] = [];
  const target = (id: string) => !ownerId || ownerId === id;
  const rename = (name: string, taken: (to: string) => boolean) => {
    if (!matchName(name, pattern)) return undefined;
    const to = replaceName(name, pattern, replacement, regex);
    if (to === name) return undefined;
    if (NAME.test(to) && !taken(to)) return to;
    skipped++;
    return undefined;
  };
  for (const g of out.globals) {
    if (!target(g.id)) continue;
    const to = rename(
      g.name,
      (n) => out.globals.some((x) => x.name === n) || !!out.stores?.some((x) => x.name === n),
    );
    if (!to) continue;
    out = renameVariable(out, g.name, to);
    if (g.public) renamedFields.push([g.name, to]);
  }
  for (const f of out.functions) {
    if (!target(f.id)) continue;
    const to = rename(f.name, (n) => out.functions.some((x) => x.name === n));
    if (!to) continue;
    const spec = {
      name: to,
      params: f.params,
      returns: f.returns,
      from: f.params.map((_, i) => i),
    };
    out = saveFunction(out, spec, f.id);
  }
  for (const r of out.records) {
    if (!target(r.id)) continue;
    const to = rename(
      r.name,
      (n) => out.records.some((x) => x.name === n) || !!out.classes?.some((x) => x.name === n),
    );
    if (!to) continue;
    const spec = { name: to, fields: r.fields, from: r.fields.map((f) => f.name) };
    out = saveRecord(out, spec, r.name);
  }

  // The checker has the last word on a rename: one that makes a new problem is skipped.
  let problems: number | undefined;
  const attempt = (name: string, taken: string[], apply: (to: string) => Program) => {
    const to = rename(name, (n) => nameCollides(taken, n));
    if (!to) return;
    problems ??= check(out).diagnostics.length;
    const next = apply(to);
    const after = check(next).diagnostics.length;
    if (after > problems) {
      skipped++;
      return;
    }
    out = next;
    problems = after;
  };
  const classIds = (out.classes ?? []).map((c) => c.id);
  for (const id of classIds.filter(target)) {
    const c = out.classes!.find((x) => x.id === id)!;
    const taken = [...out.classes!.map((x) => x.name), ...out.records.map((r) => r.name)];
    attempt(c.name, taken, (to) => renameClass(out, c.name, to));
  }
  const memberIds = (out.classes ?? []).flatMap((c) => c.members.map((m) => m.id));
  for (const id of memberIds.filter(target)) {
    const family = memberFamily(out, id);
    if (family)
      attempt(family.name, family.taken, (to) => renameMember(out, id, to, check(out).types));
  }
  const unit = (id: string) => unitsOf(out).find((u) => u.id === id)!;
  const eventIds = new Set(out.scripts.map((s) => s.id));
  for (const { id, params } of unitsOf(out)) {
    if (eventIds.has(id) || !target(id)) continue;
    params.forEach((_, i) => {
      const here = unit(id);
      attempt(here.params[i]!.name, namesNear(out, here), (to) => renameParam(out, id, i, to));
    });
  }
  for (const start of unitsOf(out)) {
    for (const { id } of localsOf(start).filter((l) => target(l.id))) {
      const here = unit(start.id);
      const local = localsOf(here).find((l) => l.id === id)!;
      attempt(local.name, namesNear(out, here), (to) => renameLocal(out, id, to));
    }
  }
  return { program: out, renamedFields, skipped };
}

/** Follows a script's renamed public variables: what nodes set them to, and what other scripts do. */
export const followRenames = (project: Project, scriptId: string, renames: Renames): Project =>
  renames.length
    ? renameForReaders(
        renameForCopies(moveFields(project, scriptId, renames), scriptId, renames),
        scriptId,
        renames,
      )
    : project;

function moveFields(project: Project, scriptId: string, renames: Renames): Project {
  const move = (node: SceneNode): SceneNode => {
    const own = node.fields?.[scriptId];
    if (!own || !renames.some(([from]) => from in own)) return node;
    const values = { ...own };
    for (const [from, to] of renames) {
      if (!(from in values)) continue;
      values[to] = values[from]!;
      delete values[from];
    }
    return { ...node, fields: { ...node.fields, [scriptId]: values } };
  };
  let next = project;
  for (const scene of project.scenes) {
    let root = scene.root;
    for (const { id } of allNodes(scene.root)) {
      const node = root && findNode(root, id);
      if (root && node && move(node) !== node) root = updateNode(root, id, move);
    }
    if (root !== scene.root) next = updateScene(next, scene.id, (s) => ({ ...s, root }));
  }
  return next;
}

/** Every script (blocks and code are the same program), or one, with the matches replaced. */
export function replaceInScripts(project: Project, options: ScriptReplace): Project {
  return replaceCounting(project, options).project;
}

/** Like replaceInScripts, with how many matches were left alone because the result wasn't valid. */
export function replaceCounting(
  project: Project,
  options: ScriptReplace,
): { project: Project; skipped: number } {
  let next = project;
  let total = 0;
  const followed: [string, Renames][] = [];
  for (const { script } of allScripts(project)) {
    if (options.scriptId && script.id !== options.scriptId) continue;
    const { program, renamedFields, skipped } = replaceInProgram(script.program, options);
    total += skipped;
    if (program === script.program) continue;
    next = updateScript(next, script.id, (s) => ({ ...s, program }));
    if (renamedFields.length) followed.push([script.id, renamedFields]);
  }
  // After every script has its replacements, which would undo these.
  for (const [id, renames] of followed) next = followRenames(next, id, renames);
  return { project: next, skipped: total };
}
