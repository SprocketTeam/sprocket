import { createFileRoute } from "@tanstack/react-router";
import { db } from "void/db";
import { postOnly } from "#lib/server/postOnly.ts";
import { fromStudioServer } from "#lib/server/studio.ts";
import { orgTeamForStudio, orgTeamsForStudio } from "#lib/server/orgTeams.ts";
import { teamForStudio, teamsForStudio } from "#lib/server/teams.ts";

const reply = (body: object, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

// Which teams someone is in, their own and their organization's (ADRs 0106 and 0109). Only the studio's server may ask, about whoever its own
// check of the session said it is.
async function answer(request: Request): Promise<Response> {
  if (!fromStudioServer(request)) return reply({ error: "Nothing here." }, 404);
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const { userId, teamId } = body ?? {};
  if (typeof userId !== "string") return reply({ error: "Send a user." }, 400);
  if (teamId === undefined) {
    const teams = await Promise.all([teamsForStudio(db, userId), orgTeamsForStudio(db, userId)]);
    return reply({ teams: teams.flat() });
  }
  if (typeof teamId !== "string") return reply({ error: "Send a team." }, 400);
  const team =
    (await teamForStudio(db, userId, teamId)) ?? (await orgTeamForStudio(db, userId, teamId));
  return reply({ team });
}

export const Route = createFileRoute("/api/teams")({
  server: { handlers: postOnly(answer) },
});
