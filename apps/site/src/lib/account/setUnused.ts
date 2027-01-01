import { createServerFn } from "@tanstack/react-start";
import { db } from "void/db";
import { PageError } from "#lib/pageError.ts";
import { getRequest } from "#lib/server/page.ts";
import { sessionOf } from "#lib/server/session.ts";
import { setUnusedYears } from "#lib/server/unused.ts";
import { UNUSED_YEARS } from "./unused.ts";

export const setUnused = createServerFn({ method: "POST" })
  .validator((data: { years: number | null }): unknown => data)
  .handler(async ({ data }) => {
    const years = (data as { years?: unknown } | null)?.years;
    const session = await sessionOf(getRequest());
    if (!session) throw new PageError(401, "Sign in first.");
    if (years !== null && !UNUSED_YEARS.includes(years as number))
      throw new PageError(400, "Pick a time.");
    const saved = await setUnusedYears(db, session.user.id, years as number | null);
    if (saved === "child") throw new PageError(403, "Your account can't do this.");
    if (saved === "email") throw new PageError(403, "Verify your email first.");
  });
