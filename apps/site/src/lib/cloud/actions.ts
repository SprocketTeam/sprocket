import { TEAM_ID } from "@sprocket/course";
import { createServerFn } from "@tanstack/react-start";
import { PageError } from "#lib/pageError.ts";
import { getRequest } from "#lib/server/page.ts";
import { sessionOf } from "#lib/server/session.ts";
import { changeInStudio } from "#lib/server/teamsStudio.ts";

// What the Sprocket Cloud page does to several projects at once. The studio checks each one, from the
// session, and what couldn't be done says why.

/** A Worker can ask for 50 things in one request, and the page sends the rest after. */
export const AT_ONCE = 20;
const TRASH_ID = /^[0-9a-f]{32}$/;

function idsIn(data: unknown, pattern: RegExp): string[] {
  const ids = (data as { ids?: unknown } | null)?.ids;
  if (
    !Array.isArray(ids) ||
    !ids.length ||
    ids.length > AT_ONCE ||
    !ids.every((id) => typeof id === "string" && pattern.test(id))
  )
    throw new PageError(400, "Pick some projects.");
  return ids as string[];
}

/** One after the other, so two with the same name don't both take it. */
async function each<T>(ids: string[], run: (id: string) => Promise<T>) {
  if (!(await sessionOf(getRequest()))) throw new PageError(401, "Sign in first.");
  const done: T[] = [];
  for (const id of ids) {
    try {
      done.push(await run(id));
    } catch (error) {
      if (!(error instanceof PageError)) throw error;
      return { done, problem: error.message };
    }
  }
  return { done, problem: undefined };
}

/** Gives back their IDs in the trash, for Undo. */
export const moveToTrash = createServerFn({ method: "POST" })
  .validator((data: { ids: string[] }): unknown => data)
  .handler(({ data }) =>
    each(idsIn(data, TEAM_ID), async (id) => {
      const { trash } = (await changeInStudio(getRequest(), `projects/${id}`, "DELETE")) as {
        trash?: string | null;
      };
      return trash ?? null;
    }),
  );

export const restoreFromTrash = createServerFn({ method: "POST" })
  .validator((data: { ids: string[] }): unknown => data)
  .handler(({ data }) =>
    each(idsIn(data, TRASH_ID), async (id) => {
      await changeInStudio(getRequest(), `trash/${id}`, "POST");
      return id;
    }),
  );

export const deleteForever = createServerFn({ method: "POST" })
  .validator((data: { ids: string[] }): unknown => data)
  .handler(({ data }) =>
    each(idsIn(data, TRASH_ID), async (id) => {
      await changeInStudio(getRequest(), `trash/${id}`, "DELETE");
      return id;
    }),
  );
