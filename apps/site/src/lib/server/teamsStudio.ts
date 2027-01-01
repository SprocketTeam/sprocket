import { studioUrl } from "@sprocket/course";
import { PageError } from "../pageError.ts";
import { askStudio } from "./studio.ts";
import type { TeamsInStudio } from "./teams.ts";

// What the site asks of the studio about teams and the trash (ADRs 0106 and 0107).

/** Not only the status: a method that a route doesn't have gets a page, with a 200. */
async function okOf(response: Response | null): Promise<boolean | null> {
  const body = response?.ok ? ((await response.json().catch(() => null)) as unknown) : null;
  return !!body && typeof body === "object" && "ok" in body ? !!body.ok : null;
}

// Moving a whole team can take a while.
const SLOW = () => AbortSignal.timeout(15_000);

/** With the shared secret, because these are about a team and not only whoever asks. */
export const teamsInStudio: TeamsInStudio = {
  drop: async (teamId) =>
    !!(await okOf(await askStudio(`team/${teamId}`, { method: "DELETE", signal: SLOW() }))),
  leave: async (teamId, userId) =>
    !!(await okOf(
      await askStudio(`team/${teamId}`, {
        method: "POST",
        body: JSON.stringify({ removed: userId }),
      }),
    )),
  hand: async (teamId, userId, storageMb) =>
    okOf(
      await askStudio(`team/${teamId}`, {
        method: "POST",
        body: JSON.stringify({ owner: userId, storageMb }),
      }),
    ),
};

/** What a team keeps, for whoever is asked to take it over. */
export async function teamSize(teamId: string): Promise<number | null> {
  const response = await askStudio(`team/${teamId}`);
  const body = response?.ok
    ? ((await response.json().catch(() => null)) as { bytes?: number } | null)
    : null;
  return body?.bytes ?? null;
}

/** A change to someone's own things, with their session, so the studio checks who they are. */
export async function changeInStudio(
  request: Request,
  path: string,
  method: "DELETE" | "POST",
  body?: object,
) {
  const response = await fetch(
    `${studioUrl(new URL(request.url).origin)}/api/x/sprocket.cloud/${path}`,
    {
      method,
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        cookie: request.headers.get("cookie") ?? "",
      },
      ...(body && { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(10_000),
    },
  ).catch(() => null);
  const answer = (await response?.json().catch(() => null)) as { error?: string } | null;
  if (response?.ok && answer) return answer;
  throw new PageError(
    response && answer?.error ? response.status : 503,
    answer?.error ?? "Couldn't reach Sprocket Studio. Try again.",
  );
}
