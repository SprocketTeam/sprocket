import type { Program } from "@sprocket/lang";
import { isRecord } from "../isRecord.ts";
import type { Project } from "../project/model.ts";

const counted = new WeakMap<Program, ReadonlyMap<string, number>>();

/** How many blocks and variables of a script come from each extension. */
function usesIn(program: Program): ReadonlyMap<string, number> {
  let uses = counted.get(program);
  if (uses) return uses;
  const found = new Map<string, number>();
  const visit = (value: unknown) => {
    if (Array.isArray(value)) return value.forEach(visit);
    if (!isRecord(value)) return;
    if (value.kind === "extension" && typeof value.extension === "string")
      found.set(value.extension, (found.get(value.extension) ?? 0) + 1);
    Object.values(value).forEach(visit);
  };
  visit(program);
  uses = found;
  counted.set(program, uses);
  return uses;
}

/** How many of a project's blocks come from an extension. */
export function blocksFrom(project: Project, extension: string): number {
  const scripts = [
    ...(project.files ?? []),
    ...(project.bases ?? []).flatMap((base) => base.scripts ?? []),
  ];
  return scripts.reduce((sum, { program }) => sum + (usesIn(program).get(extension) ?? 0), 0);
}
