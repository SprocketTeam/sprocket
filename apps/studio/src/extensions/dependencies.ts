import type { Extension, ExtensionDependency } from "@sprocket/lang";
import { versionInRange } from "./versions.ts";

// What an extension's `dependencies` come to (ADR 0058). Nothing here installs anything: the review
// shows the plan, and installs it after the person agrees.

/** An extension that was downloaded to be looked at. */
export interface Prepared {
  extension: Extension;
  source: { url: string };
  handle: { stop(): void };
}

export interface PlannedUse extends ExtensionDependency {
  /** Why the version that would be there doesn't fit. */
  problem?: string;
}

export interface PlannedDependency<P extends Prepared = Prepared> {
  id: string;
  name: string;
  state: "installed" | "off" | "install" | "update" | "problem";
  version?: string;
  problem?: string;
  /** Downloading it again could work. */
  retry?: boolean;
  pending?: P;
  /** What it needs itself. */
  uses: PlannedUse[];
}

export interface DependencyPlan<P extends Prepared = Prepared> {
  /** What the extension itself needs. */
  uses: PlannedUse[];
  /** Everything that any of them needs, by id. */
  found: ReadonlyMap<string, PlannedDependency<P>>;
}

export interface Shelf<P extends Prepared> {
  /** One that's installed or built in. */
  find(id: string): { extension: Extension; off: boolean; url?: string } | undefined;
  /** Downloads one, without its dependencies. */
  prepare(url: string): Promise<P>;
}

const MOST = 30;

/** Where a dependency is, from the address of the extension that asks for it. */
export function dependencySource(source: string, from: string, page: string): string | undefined {
  if (URL.canParse(source)) return source;
  // A file from the computer has no address to start from.
  const base = from.startsWith("/") || /^https?:/i.test(from) ? new URL(from, page) : undefined;
  return base && new URL(source, base).href;
}

export async function planDependencies<P extends Prepared>(
  root: Pick<P, "extension" | "source">,
  shelf: Shelf<P>,
  page: string,
): Promise<DependencyPlan<P>> {
  const found = new Map<string, PlannedDependency<P>>();
  const copies = (list: readonly ExtensionDependency[] = []): PlannedUse[] =>
    list.map((use) => ({ ...use }));
  const plan = { uses: copies(root.extension.dependencies), found };
  const queue = plan.uses.map((use) => ({ use, from: root.source.url }));

  const look = async (use: PlannedUse, from: string): Promise<PlannedDependency<P>> => {
    const here = shelf.find(use.id);
    const base = { id: use.id, name: here?.extension.name ?? use.id, uses: [] };
    if (here && versionInRange(here.extension.version, use.version)) {
      const { version, dependencies } = here.extension;
      const state = here.off ? "off" : "installed";
      return { ...base, state, version, uses: here.extension.builtIn ? [] : copies(dependencies) };
    }
    const failed = (problem: string, retry = false): PlannedDependency<P> => ({
      ...base,
      state: "problem",
      problem,
      ...(retry && { retry }),
    });
    if (here && (here.extension.builtIn || !use.source))
      return failed(`v${here.extension.version} is installed, and it needs ${use.version}.`);
    if (!use.source) return failed("It isn't installed, and nothing says where to get it.");
    const url = dependencySource(use.source, from, page);
    if (!url)
      return failed(
        `It should be at ${use.source}, but only an extension imported from a URL can use a path.`,
      );
    if (found.size >= MOST) return failed("There are too many dependencies.");
    let pending: P;
    try {
      pending = await shelf.prepare(url);
    } catch (error) {
      return failed(error instanceof Error ? error.message : "Couldn't download it.", true);
    }
    const { extension } = pending;
    const wrong =
      extension.id !== use.id
        ? `${url} has \`${extension.id}\` instead.`
        : !versionInRange(extension.version, use.version)
          ? `${url} has v${extension.version}, and it needs ${use.version}.`
          : undefined;
    if (wrong) {
      pending.handle.stop();
      return failed(wrong);
    }
    return {
      id: use.id,
      name: extension.name,
      state: here ? "update" : "install",
      version: extension.version,
      pending,
      uses: copies(extension.dependencies),
    };
  };

  for (let next = queue.shift(); next; next = queue.shift()) {
    const { use, from } = next;
    const version = use.id === root.extension.id ? root.extension.version : undefined;
    let there = found.get(use.id);
    if (!there && version === undefined) {
      there = await look(use, from);
      found.set(use.id, there);
      const url = there.pending?.source.url ?? shelf.find(use.id)?.url ?? "";
      queue.push(...there.uses.map((inner) => ({ use: inner, from: url })));
      continue;
    }
    // Another one asked for it first, or the two need each other.
    const chosen = version ?? there?.version;
    if (chosen !== undefined && !versionInRange(chosen, use.version))
      use.problem = `It needs ${there?.name ?? root.extension.name} ${use.version}, not v${chosen}.`;
  }
  return plan;
}

/** Every dependency that comes along with these optional ones picked, the ones others need first. */
export function neededBy<P extends Prepared>(
  plan: DependencyPlan<P>,
  picked: ReadonlySet<string> = new Set(),
) {
  const seen = new Set<string>();
  const needed: PlannedDependency<P>[] = [];
  const problems: { id: string; name: string; problem: string }[] = [];
  const visit = (uses: readonly PlannedUse[]) => {
    for (const use of uses) {
      if (use.optional && !picked.has(use.id)) continue;
      const there = plan.found.get(use.id);
      const name = there?.name ?? use.id;
      if (use.problem) problems.push({ id: use.id, name, problem: use.problem });
      if (!there || seen.has(use.id)) continue;
      seen.add(use.id);
      if (there.problem) problems.push({ id: use.id, name, problem: there.problem });
      visit(there.uses);
      needed.push(there);
    }
  };
  visit(plan.uses);
  return { needed, problems };
}

/** Stops the ones that were only downloaded to be looked at. */
export function dropPlan(plan: DependencyPlan | undefined) {
  for (const there of plan?.found.values() ?? []) there.pending?.handle.stop();
}

export interface DependencyRow<P extends Prepared = Prepared> {
  there: PlannedDependency<P>;
  /** Only the person's choice brings it along. */
  optional: boolean;
  /** It comes along with what's picked now. */
  included: boolean;
}

/** What the review lists: everything that comes along, then the optional ones that could. */
export function dependencyRows<P extends Prepared>(
  plan: DependencyPlan<P>,
  picked: ReadonlySet<string>,
): DependencyRow<P>[] {
  const { needed } = neededBy(plan, picked);
  const without = (id: string) =>
    neededBy(plan, new Set([...picked].filter((other) => other !== id))).needed;
  const rows = needed.toReversed().map((there): DependencyRow<P> => ({
    there,
    optional: picked.has(there.id) && !without(there.id).includes(there),
    included: true,
  }));
  for (const use of [...plan.uses, ...needed.flatMap((there) => there.uses)]) {
    const there = plan.found.get(use.id);
    if (use.optional && there && !rows.some((row) => row.there === there))
      rows.push({ there, optional: true, included: false });
  }
  return rows.toSorted((a, b) => Number(a.optional) - Number(b.optional));
}
