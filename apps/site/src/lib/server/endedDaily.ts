import { db } from "void/db";
import { dropLeftovers } from "./shareEnded.ts";
import { askStudio } from "./studio.ts";

/** For the daily job. */
export const dropEndedShares = () =>
  dropLeftovers(db, async (ids) => {
    const response = await askStudio("ended", { method: "POST", body: JSON.stringify({ ids }) });
    const body = response?.ok
      ? ((await response.json().catch(() => null)) as { ended?: string[] } | null)
      : null;
    return Array.isArray(body?.ended) ? body.ended : null;
  });
