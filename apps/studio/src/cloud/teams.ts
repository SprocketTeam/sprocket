import {
  readCloudType,
  TEAM_ID,
  type TeamForStudio,
  type TeamProject,
  type TeamWithProjects,
  type TrashedProject,
} from "@sprocket/course";
import { and, db, eq, inArray, ne, notExists, or, sql } from "void/db";
import { alias } from "void/schema-d1";
import { cloudProject, cloudTrash, sharedProject, teamReserve } from "../../db/schema.ts";
import { storage } from "void/storage";
import { fileColumn } from "./files.ts";
import { hasPlace, NOT_THERE, NOT_YOURS, overLimit, placeOf, rowOf, tooMany } from "./projects.ts";
import {
  bytesOfTeam,
  cloudStorage,
  fits,
  itFits,
  MB,
  setReserve,
  teamStorage,
  whyFull,
} from "./room.ts";
import { stopTeamSharing } from "./shares.ts";
import {
  fail,
  followOwner,
  managesTeam,
  mayManage,
  person,
  PROJECT_ID,
  projectsIn,
  reply,
  spaceOf,
  teamsOf,
} from "./spaces.ts";
import { purge, restore, TRASH_ID, trashTeam, untilOf } from "./trash.ts";

// Server only: teams' projects, the trash, and how storage is split (ADRs 0106 and 0107). The site
// has the teams themselves, and calls `serveTeamForSite` when one changes.

const NO_TEAMS = "Couldn't load your teams. Try again.";
const PER_HOUR = 300;

const nothing = () => fail("Nothing here.", 405);

const file = (row: typeof cloudProject.$inferSelect) => ({
  id: row.projectId,
  name: row.name,
  size: row.size,
  updatedAt: row.updatedAt.getTime(),
});

/** `GET teams`: the teams someone is in, with their projects. */
export async function listTeams(request: Request): Promise<Response> {
  if (request.method !== "GET") return nothing();
  const account = await person(request);
  if (account instanceof Response) return account;
  const { userId } = account;
  const teams = await teamsOf(userId);
  if (!teams) return fail(NO_TEAMS, 503);
  const rows = await projectsIn(teams.map(({ id }) => id));
  const list: TeamWithProjects[] = [];
  for (const team of teams) {
    const mine = rows.filter((row) => row.userId === team.id);
    if (mine.some((row) => row.ownerId !== team.ownerId)) await followOwner(team);
    list.push({
      id: team.id,
      name: team.name,
      owner: team.owner,
      mine: team.ownerId === userId,
      projects: mine.map((row): TeamProject => ({
        ...file(row),
        manage: managesTeam(userId, team) || row.addedBy === userId,
      })),
    });
  }
  return reply({ teams: list });
}

/** What someone sees in the trash: their own, all of it in the teams they manage, and what they added in others. */
const trashOf = (userId: string, teams: TeamForStudio[]) => {
  const owned = teams.filter((team) => managesTeam(userId, team)).map(({ id }) => id);
  const others = teams.filter((team) => !managesTeam(userId, team)).map(({ id }) => id);
  // One value for a whole list, because a D1 query takes 100 at most.
  const among = (ids: string[]) =>
    sql`${cloudTrash.userId} in (select value from json_each(${JSON.stringify(ids)}))`;
  return or(
    eq(cloudTrash.userId, userId),
    among(owned),
    and(among(others), eq(cloudTrash.addedBy, userId)),
  );
};

/** `GET trash`, `POST trash/<item>` to restore one, and `DELETE trash/<item>` to delete it for good. */
export async function serveTrash(request: Request, id: string): Promise<Response> {
  const account = await person(request);
  if (account instanceof Response) return account;
  const { userId } = account;
  const teams = await teamsOf(userId);
  // Someone's own trash shows without the teams, but nothing about a team is guessed.
  const seen = trashOf(userId, teams ?? []);

  if (!id) {
    if (request.method !== "GET") return nothing();
    const rows = await db.select().from(cloudTrash).where(seen);
    const names = new Map(teams?.map((team) => [team.id, team.name]));
    const items = rows
      .toSorted((a, b) => b.deletedAt.getTime() - a.deletedAt.getTime())
      .map((row): TrashedProject => ({
        id: row.id,
        name: row.name,
        type: readCloudType(row.type),
        size: row.size,
        deletedAt: row.deletedAt.getTime(),
        until: untilOf(row.deletedAt),
        team: row.ownerId === null ? null : { id: row.userId, name: names.get(row.userId) ?? "" },
      }));
    return reply({ items, teams: !!teams });
  }

  if (request.method !== "POST" && request.method !== "DELETE") return nothing();
  if (await overLimit(`trash:${userId}`, PER_HOUR))
    return fail("Too many changes. Try again in a while.", 429);
  const [item] = TRASH_ID.test(id)
    ? await db
        .select()
        .from(cloudTrash)
        .where(and(eq(cloudTrash.id, id), seen))
    : [];
  if (!item) return teams ? fail("That isn't in the trash.", 404) : fail(NO_TEAMS, 503);
  if (request.method === "DELETE") {
    await purge(db, storage, [item.id]);
    return reply({ ok: true });
  }
  const space = await spaceOf(account, item.ownerId === null ? null : item.userId);
  if (space instanceof Response) return space;
  const projectId = await restore(item, space.most);
  if (projectId === false) return fail(tooMany(space, userId), 403);
  return reply({ ok: true, id: projectId, team: space.team?.id ?? null });
}

/** `POST move/<project>?from=<team>&to=<team>`, where leaving one out means someone's own projects. */
export async function moveProject(request: Request, projectId: string): Promise<Response> {
  if (request.method !== "POST") return nothing();
  if (!PROJECT_ID.test(projectId)) return fail(NOT_THERE, 404);
  const account = await person(request);
  if (account instanceof Response) return account;
  const { userId } = account;
  const { searchParams } = new URL(request.url);
  const [fromId, toId] = [searchParams.get("from") || null, searchParams.get("to") || null];
  if (fromId === toId) return fail("It's already there.", 400);
  if (await overLimit(`move:${userId}`, PER_HOUR))
    return fail("Too many changes. Try again in a while.", 429);
  const from = await spaceOf(account, fromId);
  if (from instanceof Response) return from;
  const to = await spaceOf(account, toId);
  if (to instanceof Response) return to;

  const row = await rowOf(from, projectId);
  if (!row) return fail(NOT_THERE, 404);
  if (!mayManage(userId, from, row)) return fail(NOT_YOURS, 403);
  // Its people may be children, and the other team can have anyone in it.
  if (from.team?.organization && to.team && to.team.ownerId !== from.team.ownerId)
    return fail("A project can't move from an organization's team to a team outside it.", 403);
  const there = alias(cloudProject, "there");
  const except = { project: { space: from.id, id: projectId } };
  const moved = await db
    .update(cloudProject)
    .set({
      userId: to.id,
      ownerId: to.team?.ownerId ?? null,
      addedBy: to.team ? userId : null,
      // Its old key could say whose it was.
      file: fileColumn,
    })
    .where(
      and(
        placeOf(from, projectId),
        eq(cloudProject.updatedAt, row.updatedAt),
        fits(to.room, row.size, except),
        hasPlace(to),
        notExists(
          db
            .select({ one: sql`1` })
            .from(there)
            .where(and(eq(there.userId, to.id), eq(there.projectId, projectId))),
        ),
      ),
    )
    .returning({ id: cloudProject.projectId });
  if (!moved.length) {
    if (await rowOf(to, projectId))
      return fail(`${to.team ? "The team already has" : "You already have"} this project.`, 409);
    if (!(await itFits(to.room, row.size, except)))
      return fail(await whyFull(to.room, account.plan.name, userId), 403);
    if ((await rowOf(from, projectId))?.updatedAt.getTime() !== row.updatedAt.getTime())
      return fail("Someone saved this project just now. Try again.", 409);
    return fail(tooMany(to, userId), 403);
  }
  // The mover's link goes with it. Other people's were for the team's project.
  await db
    .update(sharedProject)
    .set({ teamId: to.team?.id ?? null })
    .where(
      and(
        eq(sharedProject.userId, userId),
        eq(sharedProject.projectId, projectId),
        from.team ? eq(sharedProject.teamId, from.id) : undefined,
      ),
    );
  if (from.team) await stopTeamSharing(from.id, { projectId });
  return reply({ ok: true });
}

/** `GET storage?team=<team>`, and `POST` with `{ reserveMb }` from its owner, or null to share the rest. */
export async function serveStorage(request: Request): Promise<Response> {
  if (request.method !== "GET" && request.method !== "POST") return nothing();
  const account = await person(request);
  if (account instanceof Response) return account;
  const { userId } = account;
  const teamId = new URL(request.url).searchParams.get("team");
  if (!teamId) return request.method === "GET" ? reply(await cloudStorage(userId)) : nothing();
  const space = await spaceOf(account, teamId);
  if (space instanceof Response) return space;
  const { team, room } = space;
  if (request.method === "POST" && team) {
    if (!managesTeam(userId, team)) return fail("Only the team's owner can do this.", 403);
    const body = (await request.json().catch(() => null)) as { reserveMb?: unknown } | null;
    const mb = body?.reserveMb;
    if (
      mb !== null &&
      !(typeof mb === "number" && Number.isInteger(mb) && mb > 0 && mb <= 1_000_000)
    )
      return fail("Enter a whole number of MB.", 400);
    if (await overLimit(`reserve:${userId}`, PER_HOUR))
      return fail("Too many changes. Try again in a while.", 429);
    await followOwner(team);
    const why = await setReserve({ storage: room.storage, team: team.id }, mb && mb * MB);
    if (why) return fail(why, 409);
  }
  return reply(await teamStorage(teamId));
}

/**
 * `/api/shared/team/<team>`, only for the site's server, which has checked who is asking. DELETE puts
 * its projects in the owner's trash. POST `{ removed }` ends the links of someone who isn't in it
 * anymore, and `{ owner, storageMb }` hands its storage to someone else if it fits.
 */
export async function serveTeamForSite(request: Request, teamId: string): Promise<Response> {
  if (!TEAM_ID.test(teamId)) return fail("Nothing here.", 404);
  if (request.method === "DELETE") {
    await stopTeamSharing(teamId);
    await trashTeam(teamId);
    await db.delete(teamReserve).where(eq(teamReserve.teamId, teamId));
    return reply({ ok: true });
  }
  if (request.method === "GET") {
    const projects = await projectsIn([teamId]);
    const [used] = await db.all<{ bytes: number }>(sql`select ${bytesOfTeam(teamId)} as bytes`);
    return reply({ projects: projects.length, bytes: used?.bytes ?? 0 });
  }
  if (request.method !== "POST") return nothing();
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (typeof body?.removed === "string") {
    await stopTeamSharing(teamId, { userId: body.removed });
    return reply({ ok: true });
  }
  const { owner, storageMb } = body ?? {};
  if (typeof owner !== "string" || !owner) return fail("Send what changed.", 400);
  // Without a size, it goes back to the owner it had, who has room for it.
  const room =
    typeof storageMb === "number"
      ? fits(
          { storage: { userId: owner, bytes: storageMb * MB }, team: teamId },
          bytesOfTeam(teamId),
          { team: teamId },
        )
      : sql`true`;
  // The same condition for both: what the team keeps isn't counted as the new owner's on either side.
  const [[fit]] = await db.batch([
    db.select({ fits: sql<number>`${room}`.as("fits") }).from(sql`(select 1)`),
    db
      .update(cloudProject)
      .set({ ownerId: owner })
      .where(and(eq(cloudProject.userId, teamId), room)),
    db
      .update(cloudTrash)
      .set({ ownerId: owner })
      .where(and(eq(cloudTrash.userId, teamId), room)),
  ]);
  // The new owner picks what to reserve.
  if (fit?.fits)
    await db
      .delete(teamReserve)
      .where(and(eq(teamReserve.teamId, teamId), ne(teamReserve.ownerId, owner)));
  return reply({ ok: !!fit?.fits });
}

/** What a deleted account leaves in teams that others own has nobody's name on it. */
export async function forgetInTeams(userId: string) {
  for (const table of [cloudProject, cloudTrash])
    await db.update(table).set({ addedBy: null }).where(eq(table.addedBy, userId));
}

/** Everything in the teams that an account owns goes with it. */
export async function endTeams(teams: string[]) {
  for (const team of teams) await stopTeamSharing(team);
  for (let i = 0; i < teams.length; i += 50) {
    const some = teams.slice(i, i + 50);
    await db.delete(cloudProject).where(inArray(cloudProject.userId, some));
    await db.delete(cloudTrash).where(inArray(cloudTrash.userId, some));
    await db.delete(teamReserve).where(inArray(teamReserve.teamId, some));
  }
}
