import type { ShareForSite } from "@sprocket/course";
import { db } from "void/db";
import type { Site } from "#lib/server/comments.ts";
import { PageError } from "#lib/pageError.ts";
import { standingOf } from "#lib/server/standing.ts";
import { askStudio } from "#lib/server/studio.ts";

// Server only: the real database, accounts, and studio, for the functions that tests run without them.

async function share(id: string): Promise<ShareForSite | null> {
  const response = await askStudio(`share/${encodeURIComponent(id)}`);
  if (response?.status === 404) return null;
  const found = response?.ok
    ? ((await response.json().catch(() => null)) as ShareForSite | null)
    : null;
  if (!found) throw new PageError(503, "Couldn't reach Sprocket Studio. Try again in a while.");
  return found;
}

export const site: Site = { db, standing: standingOf, share };
