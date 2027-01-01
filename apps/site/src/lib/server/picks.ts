import { DOMAIN, SHARE_ID } from "@sprocket/course";
import { cleanLine, publicTextProblem } from "@sprocket/safety/text";
import { desc, eq, sql } from "void/db";
import { pick } from "../../../db/schema.ts";
import { edited } from "../dashboard/format.ts";
import {
  MAX_SUMMARY,
  SHELVES,
  type ManagedPick,
  type PickForm,
  type ShownPick,
} from "../explore/picks.ts";
import { likeCounts } from "./likes.ts";
import type { Database } from "./notify.ts";
import { ownersOf, profilesShown } from "./owners.ts";
import type { AskShared, SharedNow } from "./sharedProjects.ts";

// Explore's projects (ADR 0089). Only `explore/managePicks.ts` calls what changes them, after it checks for staff.

/** The most the studio answers about at once. */
export const MOST_PICKS = 90;

/** `shown` is null when the studio doesn't answer. */
export async function readPicks(
  db: Database,
  ask: AskShared,
): Promise<{ shown: ShownPick[] | null; managed: ManagedPick[] }> {
  const rows = await db.select().from(pick).orderBy(desc(pick.createdAt)).limit(MOST_PICKS);
  const picks = rows.map(({ shareId, shelf, summary, featured }) => ({
    id: shareId,
    shelf: shelf === "app" ? ("app" as const) : ("game" as const),
    summary,
    featured,
  }));
  if (!picks.length) return { shown: [], managed: [] };
  const ids = picks.map((p) => p.id);
  const found = await ask(ids);
  if (!found)
    return {
      shown: null,
      managed: picks.map((p) => ({ ...p, name: null, state: "unknown" as const })),
    };
  const [owners, profiles, likes] = await Promise.all([
    ownersOf(
      db,
      found.map((p) => p.userId),
    ),
    profilesShown(
      db,
      found.map((p) => p.userId),
    ),
    likeCounts(db, ids),
  ]);
  const shared = new Map(found.map((project) => [project.id, project]));
  const all = picks.map((p) => {
    const project = shared.get(p.id);
    return { ...p, project, state: stateOf(project, owners) };
  });
  return {
    shown: all.flatMap(({ project, state, ...p }) =>
      project && state === "shown"
        ? {
            ...p,
            name: project.name,
            maker: project.username,
            profile: profiles.has(project.userId),
            badge: profiles.get(project.userId) ?? null,
            updated: edited(project.updatedAt),
            likes: likes.get(p.id) ?? 0,
          }
        : [],
    ),
    managed: all.map(({ project, state, ...p }) => ({ ...p, name: project?.name ?? null, state })),
  };
}

/** A link is private to the people who have it, unless its owner made the project public (ADR 0102). */
function stateOf(
  project: SharedNow | undefined,
  owners: Set<string>,
): "shown" | "unlisted" | "gone" {
  if (!project || !owners.has(project.userId)) return "gone";
  return project.audience === "public" ? "shown" : "unlisted";
}

/** The id in a project's link, or the id alone. */
export function shareIdIn(text: string): string | undefined {
  const id = /(?:\/p\/|\/projects\/id\/|[?&]share=)([^/?#&]+)/.exec(text)?.[1] ?? text.trim();
  return SHARE_ID.test(id) ? id : undefined;
}

/** Adds a pick, or changes the one with `editing` as its id. Returns the problem, if there is one. */
export async function savePick(
  db: Database,
  ask: AskShared,
  form: Partial<Record<keyof PickForm, unknown>>,
  editing?: string,
): Promise<string | undefined> {
  const shelf = SHELVES.find((s) => s.value === form.shelf)?.value;
  if (!shelf) return "Pick a shelf.";
  const summary = typeof form.summary === "string" ? cleanLine(form.summary) : "";
  if (!summary) return "Write a summary.";
  if (summary.length > MAX_SUMMARY) return `Keep the summary to ${MAX_SUMMARY} characters.`;
  const wrong = publicTextProblem(summary, "The summary", DOMAIN);
  if (wrong) return wrong;
  const featured = form.featured === true;

  if (editing !== undefined) {
    const changed = await db
      .update(pick)
      .set({ shelf, summary, featured })
      .where(eq(pick.shareId, editing))
      .returning({ id: pick.shareId });
    if (!changed.length) return "That project isn't on Explore anymore.";
    if (featured) await featureOnly(db, editing);
    return;
  }

  const id = typeof form.link === "string" ? shareIdIn(form.link) : undefined;
  if (!id) return "Paste a shared project's link or ID.";
  const picked = await db.select({ id: pick.shareId }).from(pick);
  if (picked.some((p) => p.id === id)) return "That project is already on Explore.";
  if (picked.length >= MOST_PICKS)
    return `Explore holds ${MOST_PICKS} projects. Remove one before you add another.`;
  const found = await ask([id]);
  if (!found) return "Couldn't reach Sprocket Studio.";
  const project = found.find((p) => p.id === id);
  const state = stateOf(project, await ownersOf(db, project ? [project.userId] : []));
  if (state === "gone") return "That project isn't shared.";
  if (state === "unlisted")
    return "That project isn't public, so only people with its link can find it.";
  await db
    .insert(pick)
    .values({ shareId: id, shelf, summary, featured, createdAt: new Date() })
    .onConflictDoNothing();
  if (featured) await featureOnly(db, id);
}

const featureOnly = (db: Database, id: string) =>
  db.update(pick).set({ featured: sql`${pick.shareId} = ${id}` });

export async function removePick(db: Database, id: string) {
  await db.delete(pick).where(eq(pick.shareId, id));
}
