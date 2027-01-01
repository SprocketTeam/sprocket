import { TEAM_ID, type TeamForStudio, type TeamRoom } from "@sprocket/course";
import { and, db, eq, inArray, isNotNull, ne } from "void/db";
import { cloudProject, cloudTrash, teamReserve } from "../../db/schema.ts";
import { signedIn, type Signed } from "../account/session.ts";
import { askSite } from "./askSite.ts";
import { MB, type Place } from "./room.ts";
import { fromElsewhere } from "./shareStore.ts";

// Server only: where a cloud project is, in someone's own space or in a team's (ADR 0106). The site
// knows who is in a team, and is asked again for each request, so removing someone counts at once.

export const NO_STORE = { "Cache-Control": "no-store" };
export const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: NO_STORE });
export const fail = (error: string, status: number, more: object = {}) =>
  reply({ error, ...more }, status);

export const PROJECT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const LEFT = "You aren't in this team.";
const NO_ANSWER = "Couldn't reach the account server.";

export interface Space {
  /** An account's id or a team's: `userId` in `cloud_project`. */
  id: string;
  team: TeamRoom | null;
  /** Whose storage it uses. */
  room: Place;
  /** The most projects it can have, or null for no limit. */
  most: number | null;
}

/** Who is asking, from their session, or the answer to give instead. */
export async function person(
  request: Request,
  signIn = "Sign in to use Sprocket Cloud.",
): Promise<Signed | Response> {
  if (request.method !== "GET" && fromElsewhere(request))
    return fail("Not allowed from another site.", 403);
  const account = await signedIn(request).catch(() => undefined);
  if (account === undefined) return fail(NO_ANSWER, 503);
  return account ?? fail(signIn, 401);
}

async function ask<T>(body: { userId: string; teamId?: string }): Promise<T | undefined> {
  const response = await askSite("/api/teams", body);
  return response?.ok
    ? ((await response.json().catch(() => undefined)) as T | undefined)
    : undefined;
}

/** The teams someone is in, or undefined when the site doesn't answer. */
export const teamsOf = async (userId: string) =>
  (await ask<{ teams: TeamForStudio[] }>({ userId }))?.teams;

/** One team that someone is in, null when they aren't, or undefined when the site doesn't answer. */
export const teamOf = async (userId: string, teamId: string) =>
  TEAM_ID.test(teamId) ? (await ask<{ team: TeamRoom | null }>({ userId, teamId }))?.team : null;

const ownSpace = ({ userId, plan }: Signed): Space => ({
  id: userId,
  team: null,
  room: { storage: { userId, bytes: plan.limits.storageMb * MB }, team: null },
  most: null,
});

/** Someone's own space, or a team's when they're in it. */
export async function spaceOf(account: Signed, teamId: string | null): Promise<Space | Response> {
  if (teamId === null) return ownSpace(account);
  const team = await teamOf(account.userId, teamId);
  if (team === undefined) return fail(NO_ANSWER, 503);
  if (!team) return fail(LEFT, 403, { problem: "left" });
  return {
    id: team.id,
    team,
    room: {
      storage: {
        userId: team.ownerId,
        bytes: team.storageMb * MB,
        organization: team.organization,
      },
      team: team.id,
    },
    most: team.projects,
  };
}

/** Someone's own team, or one of their organization's that they manage. */
export const managesTeam = (userId: string, team: Pick<TeamForStudio, "ownerId" | "manage">) =>
  team.ownerId === userId || !!team.manage;

/** Whether someone may take a project out of its space: their own, one they added, or in a team they manage. */
export const mayManage = (
  userId: string,
  space: Pick<Space, "team">,
  row: { addedBy: string | null },
) => !space.team || managesTeam(userId, space.team) || row.addedBy === userId;

/** The site says who owns a team. This follows if a handover stopped halfway. */
export async function followOwner(team: TeamForStudio) {
  for (const table of [cloudProject, cloudTrash])
    await db
      .update(table)
      .set({ ownerId: team.ownerId })
      .where(and(eq(table.userId, team.id), ne(table.ownerId, team.ownerId)));
  await db
    .delete(teamReserve)
    .where(and(eq(teamReserve.teamId, team.id), ne(teamReserve.ownerId, team.ownerId)));
}

/** Teams whose projects use this account's storage. */
export async function ownedTeamIds(userId: string): Promise<string[]> {
  const rows = await Promise.all(
    [cloudProject, cloudTrash].map((table) =>
      db
        .selectDistinct({ id: table.userId })
        .from(table)
        .where(and(eq(table.ownerId, userId), isNotNull(table.ownerId))),
    ),
  );
  return [...new Set(rows.flat().map(({ id }) => id))];
}

/** A D1 query takes 100 values at most. */
export async function projectsIn(teams: string[]) {
  const rows: (typeof cloudProject.$inferSelect)[] = [];
  for (let i = 0; i < teams.length; i += 50)
    rows.push(
      ...(await db
        .select()
        .from(cloudProject)
        .where(inArray(cloudProject.userId, teams.slice(i, i + 50)))),
    );
  return rows.toSorted((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
}
