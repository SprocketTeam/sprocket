import type { CloudStorage, TeamStorage } from "@sprocket/course";
import { and, db, eq, ne, not, or, sql } from "void/db";
import type { SQLiteTable } from "void/schema-d1";
import {
  cloudProject,
  cloudTrash,
  lessonProject,
  sharedProject,
  teamReserve,
} from "../../db/schema.ts";

// Server only: whether something fits in someone's Sprocket Cloud storage. The conditions here go in
// the same statement as the write they allow, so two uploads at once can't both take the last room.

type SQL = ReturnType<typeof sql>;

/** Whose storage it uses, and how much they have. */
export interface Storage {
  /** An account's ID, or an organization's (ADR 0109). */
  userId: string;
  bytes: number;
  organization?: boolean;
}

export const MB = 1024 * 1024;

/** Where a write goes: someone's own projects, or a team they own (ADR 0106). */
export interface Place {
  storage: Storage;
  /** Null for their own projects. */
  team: string | null;
}

/** What a write replaces or moves, so it isn't counted twice. */
export interface Except {
  /** A project in a space, which is an account's or a team's id. */
  project?: { space: string; id: string };
  /** What this person shares of a project. */
  share?: string;
  /** All of a team. */
  team?: string;
}

const total = (table: SQLiteTable & { size: unknown }, where: SQL | undefined) =>
  sql<number>`(select coalesce(sum(${table.size}), 0) from ${table} where ${where})`;

const notProject = ({ project }: Except) =>
  project &&
  not(and(eq(cloudProject.userId, project.space), eq(cloudProject.projectId, project.id))!);

const ownBytes = (userId: string, except: Except = {}) =>
  sql<number>`(${total(cloudProject, and(eq(cloudProject.userId, userId), notProject(except)))}
    + ${total(cloudTrash, eq(cloudTrash.userId, userId))}
    + ${total(lessonProject, eq(lessonProject.userId, userId))}
    + ${total(sharedProject, and(eq(sharedProject.userId, userId), except.share ? ne(sharedProject.projectId, except.share) : undefined))})`;

const teamBytes = (userId: string, except: Except = {}) =>
  sql<number>`(${total(cloudProject, and(eq(cloudProject.ownerId, userId), notProject(except), except.team ? ne(cloudProject.userId, except.team) : undefined))}
    + ${total(cloudTrash, and(eq(cloudTrash.ownerId, userId), except.team ? ne(cloudTrash.userId, except.team) : undefined))})`;

const reserves = (userId: string) => eq(teamReserve.ownerId, userId);

/** What a team keeps, without what a write replaces. */
const oneTeam = (team: string, except: Except = {}) =>
  sql<number>`(${total(cloudProject, and(eq(cloudProject.userId, team), notProject(except)))}
    + ${total(cloudTrash, eq(cloudTrash.userId, team))})`;

/** What's outside every reserve: their own, and the teams that don't have one. */
const looseBytes = (userId: string, except: Except = {}) => {
  const reserved = sql`(select ${teamReserve.teamId} from ${teamReserve} where ${reserves(userId)})`;
  const teams = (table: typeof cloudProject | typeof cloudTrash, more?: SQL) =>
    total(
      table,
      and(
        eq(table.ownerId, userId),
        sql`${table.userId} not in ${reserved}`,
        except.team ? ne(table.userId, except.team) : undefined,
        more,
      ),
    );
  return sql<number>`(${ownBytes(userId, except)} + ${teams(cloudProject, notProject(except))} + ${teams(cloudTrash)})`;
};

const reservedBytes = (userId: string, not?: string) =>
  sql<number>`(select coalesce(sum(${teamReserve.bytes}), 0) from ${teamReserve}
    where ${and(reserves(userId), not ? ne(teamReserve.teamId, not) : undefined)})`;

const reserveOf = ({ storage, team }: Place) =>
  sql<number | null>`(select ${teamReserve.bytes} from ${teamReserve}
    where ${and(reserves(storage.userId), eq(teamReserve.teamId, team ?? ""))})`;

/** Whether `size` more fits, for the `where` of a write. `size` can be a query for a sum. */
export const fits = (place: Place, size: number | SQL, except: Except = {}) => {
  const { storage, team } = place;
  const loose = sql`${looseBytes(storage.userId, except)} + ${size}
    <= ${storage.bytes} - ${reservedBytes(storage.userId)}`;
  if (!team) return sql`(${loose})`;
  const reserve = reserveOf(place);
  // The whole plan counts too, because a smaller one can leave a reserve that's bigger than it.
  return sql`(case when ${reserve} is null then ${loose}
    else ${oneTeam(team, except)} + ${size} <= ${reserve}
      and ${ownBytes(storage.userId, except)} + ${teamBytes(storage.userId, except)} + ${size} <= ${storage.bytes} end)`;
};

/** What a team keeps, wherever its owner's other things are. */
export const bytesOfTeam = (teamId: string) => oneTeam(teamId);

const one = async <T>(value: SQL) =>
  (await db.all<{ value: T }>(sql`select ${value} as value`))[0]!.value;

export const itFits = async (...of: Parameters<typeof fits>) => !!(await one<number>(fits(...of)));

export async function cloudStorage(userId: string): Promise<CloudStorage> {
  const [[row], set] = await Promise.all([
    db.all<Omit<CloudStorage, "reserves">>(sql`select
      ${ownBytes(userId)} as own,
      ${teamBytes(userId)} as teams,
      ${total(cloudTrash, or(eq(cloudTrash.userId, userId), eq(cloudTrash.ownerId, userId)))} as trash`),
    db
      .select({
        team: teamReserve.teamId,
        bytes: teamReserve.bytes,
        used: sql<number>`(${total(cloudProject, sql`${cloudProject.userId} = ${teamReserve.teamId}`)}
          + ${total(cloudTrash, sql`${cloudTrash.userId} = ${teamReserve.teamId}`)})`,
      })
      .from(teamReserve)
      .where(reserves(userId)),
  ]);
  return { ...row!, reserves: set };
}

/** What a team has set aside, and what it uses, for the people in it. */
export async function teamStorage(teamId: string): Promise<TeamStorage> {
  const [row] = await db.all<TeamStorage>(sql`select ${bytesOfTeam(teamId)} as used,
    ${total(cloudTrash, eq(cloudTrash.userId, teamId))} as trash,
    (select ${teamReserve.bytes} from ${teamReserve} where ${eq(teamReserve.teamId, teamId)}) as reserve`);
  return row!;
}

/** Rounded up for what's used and down for what's left, so the numbers never say that it fits. A few bytes don't change either. */
const inMb = (bytes: number) => `${Math.ceil((bytes / MB) * 10 - 0.001) / 10} MB`;
const left = (bytes: number) => `${Math.floor((bytes / MB) * 10 + 0.001) / 10} MB`;

/** Why something didn't fit, for whoever tried. Only the owner learns how much the owner has. */
export async function whyFull(place: Place, planName: string, viewer: string): Promise<string> {
  const { storage, team } = place;
  const reserve = team ? await one<number | null>(reserveOf(place)) : null;
  if (reserve !== null)
    return `The team has ${left(reserve)} in Sprocket Cloud, and this project doesn't fit.`;
  if (storage.userId !== viewer)
    return `The team's ${storage.organization ? "organization" : "owner"} doesn't have room in Sprocket Cloud for this project.`;
  const { trash, reserves: set } = await cloudStorage(storage.userId);
  const reserved = set.reduce((sum, { bytes }) => sum + bytes, 0);
  const what = `The ${planName} plan has ${left(storage.bytes)} in Sprocket Cloud${reserved ? `, ${inMb(reserved)} of it is reserved for teams` : ""}`;
  return `${what}, and this project doesn't fit. ${trash ? `Your trash uses ${inMb(trash)} of it.` : "Delete a project to make room."}`;
}

/** Sets what a team has for itself, or null to share the rest with everything else. A string says why not. */
export async function setReserve(
  { storage, team }: Place & { team: string },
  bytes: number | null,
): Promise<string | null> {
  const { userId } = storage;
  // In one statement with what's used, because an upload can arrive meanwhile.
  const others = reservedBytes(userId, team);
  const loose = looseBytes(userId, { team });
  if (bytes === null) {
    const gone = await db
      .delete(teamReserve)
      .where(
        and(
          eq(teamReserve.teamId, team),
          reserves(userId),
          sql`${loose} + ${oneTeam(team)} <= ${storage.bytes} - ${others}`,
        ),
      )
      .returning({ team: teamReserve.teamId });
    if (gone.length || (await one<number | null>(reserveOf({ storage, team }))) === null)
      return null;
    return "What the team keeps doesn't fit in the rest of your storage. Delete a project to make room.";
  }
  const set = await db.all(sql`insert into ${teamReserve} (team_id, owner_id, bytes)
    select ${team}, ${userId}, ${bytes}
    where ${oneTeam(team)} <= ${bytes} and ${loose} + ${bytes} <= ${storage.bytes} - ${others}
    on conflict (team_id) do update set bytes = excluded.bytes, owner_id = excluded.owner_id
    returning team_id`);
  if (set.length) return null;
  const used = await one<number>(oneTeam(team));
  if (used > bytes) return `The team already uses ${inMb(used)}.`;
  const room = await one<number>(sql`${storage.bytes} - ${others} - ${loose}`);
  return `You have ${left(Math.max(0, room))} left to reserve.`;
}
