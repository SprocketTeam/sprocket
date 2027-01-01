import {
  DOMAIN,
  planOf,
  TEAM_ID,
  type PlanLimits,
  type TeamForStudio,
  type TeamRoom,
} from "@sprocket/course";
import { cleanLine, publicTextProblem } from "@sprocket/safety/text";
import { and, count, desc, eq, exists, ne, notExists, or, sql } from "void/db";
import { alias } from "void/schema-d1";
import { member, organization, team, teamInvite, teamMember, user } from "../../../db/schema.ts";
import { readBadge } from "@sprocket/ui/lib/badges";
import { PageError } from "../pageError.ts";
import { MAX_TEAM_NAME } from "../teams/rules.ts";
import { colorOf, mayMeet, meets, notBlocked, takeTurn, visible } from "./follows.ts";
import { notify, type Database } from "./notify.ts";
import { planFor } from "./plan.ts";

// Teams (ADR 0106): who is in one. The studio keeps their projects and asks here about each request.
// Everything takes the database first, so tests run it in Node.

export const TEAMS_A_DAY = 20;
/** That one person owns. */
export const MOST_TEAMS = 50;
export const INVITES_A_DAY = 50;

/** What a change needs from the studio. Null when it didn't answer. */
export interface TeamsInStudio {
  /** Puts a team's projects in its owner's trash. */
  drop: (teamId: string) => Promise<boolean>;
  /** Ends the links that someone made of a team's projects. */
  leave: (teamId: string, userId: string) => Promise<boolean>;
  /** Counts a team toward someone's storage. False when it doesn't fit, and without a size it always does. */
  hand: (teamId: string, userId: string, storageMb?: number) => Promise<boolean | null>;
}

const one = { one: sql`1` };
const gone = () => new PageError(404, "There's no team here.");
const refused = () => new PageError(403, "Your account can't use teams.");
const tooOften = () => new PageError(429, "You did this too many times today. Try again tomorrow.");
const noStudio = () => new PageError(503, "Couldn't reach Sprocket Studio. Try again.");

const owner = alias(user, "owner");

const isMember = (db: Database, userId: string) =>
  exists(
    db
      .select(one)
      .from(teamMember)
      .where(and(eq(teamMember.teamId, team.id), eq(teamMember.userId, userId))),
  );

const canMeet = (db: Database, userId: string, now: number) =>
  exists(
    db
      .select(one)
      .from(user)
      .where(and(eq(user.id, userId), meets(db, now))),
  );

/**
 * Teams someone may look at. An account that nobody else can see keeps only the ones it owns, to hand
 * them over or delete them.
 */
const seenBy = (db: Database, userId: string, now: number) =>
  or(eq(team.ownerId, userId), and(isMember(db, userId), canMeet(db, userId, now)));

/** Everyone, with the owner, who may or may not have a row too. */
const people = sql<number>`(1 + (select count(*) from ${teamMember}
  where ${teamMember.teamId} = ${team.id} and ${teamMember.userId} <> ${team.ownerId}))`;
const waiting = sql<number>`(select count(*) from ${teamInvite} where ${teamInvite.teamId} = ${team.id})`;

/** What the owner's own plan and those of their approved organizations allow together. */
async function limitsOf(db: Database, ownerId: string) {
  const [mine, orgs] = await Promise.all([
    db.select({ plan: user.plan }).from(user).where(eq(user.id, ownerId)),
    db
      .select({ plan: organization.plan })
      .from(member)
      .innerJoin(organization, eq(member.organizationId, organization.id))
      .where(and(eq(member.userId, ownerId), eq(organization.status, "approved"))),
  ]);
  const limits = [planOf(mine[0]?.plan), ...orgs.map((row) => planOf(row.plan))].map(
    (p) => p.limits,
  );
  const most = (of: (l: PlanLimits) => number | null) =>
    limits.some((l) => of(l) === null) ? null : Math.max(...limits.map((l) => of(l)!));
  return { teamPeople: most((l) => l.teamPeople), teamProjects: most((l) => l.teamProjects) };
}

async function mustMeet(db: Database, userId: string, now: number) {
  if (!(await mayMeet(db, userId, now))) throw refused();
}

async function find(db: Database, userId: string, teamId: string, now: number) {
  const [row] = TEAM_ID.test(teamId)
    ? await db
        .select()
        .from(team)
        .where(and(eq(team.id, teamId), seenBy(db, userId, now)))
    : [];
  if (!row) throw gone();
  return row;
}

async function owned(db: Database, userId: string, teamId: string, now: number) {
  const row = await find(db, userId, teamId, now);
  if (row.ownerId !== userId) throw new PageError(403, "Only the team's owner can do this.");
  return row;
}

function readName(typed: string) {
  const name = cleanLine(typed);
  if (!name) throw new PageError(400, "Enter a name.");
  if (name.length > MAX_TEAM_NAME)
    throw new PageError(400, `A team's name has at most ${MAX_TEAM_NAME} characters.`);
  const problem = publicTextProblem(name, "The team's name", DOMAIN);
  if (problem) throw new PageError(400, problem);
  return name;
}

export async function createTeam(db: Database, me: string, typed: string, now = Date.now()) {
  await mustMeet(db, me, now);
  const name = readName(typed);
  const [mine] = await db.select({ n: count() }).from(team).where(eq(team.ownerId, me));
  if ((mine?.n ?? 0) >= MOST_TEAMS)
    throw new PageError(409, `You can own ${MOST_TEAMS} teams. Delete one first.`);
  if (!(await takeTurn(db, me, "team", TEAMS_A_DAY, now))) throw tooOften();
  const id = crypto.randomUUID();
  await db
    .insert(team)
    .values({ id, name, ownerId: me, createdAt: new Date(now), updatedAt: new Date(now) });
  return id;
}

export async function renameTeam(
  db: Database,
  me: string,
  teamId: string,
  typed: string,
  now = Date.now(),
) {
  const row = await owned(db, me, teamId, now);
  const name = readName(typed);
  await db
    .update(team)
    .set({ name, updatedAt: new Date(now) })
    .where(and(eq(team.id, row.id), eq(team.ownerId, me)));
}

/** By name. */
export async function teamsWith(db: Database, me: string, now = Date.now()) {
  const rows = await db
    .select({
      id: team.id,
      name: team.name,
      ownerId: team.ownerId,
      people,
      offered: sql<number>`${team.handTo} is ${me}`.mapWith(Boolean),
    })
    .from(team)
    .where(seenBy(db, me, now))
    .orderBy(team.name, team.id);
  return rows.map(({ ownerId, ...row }) => ({ ...row, mine: ownerId === me }));
}

/** One team, for its page. Only its owner gets IDs, to say who a button is about. */
export async function teamPage(db: Database, me: string, teamId: string, now = Date.now()) {
  const row = await find(db, me, teamId, now);
  const mine = row.ownerId === me;
  const [members, invites, limits] = await Promise.all([
    db
      .select({
        id: user.id,
        username: user.username,
        profile: user.profile,
        badge: user.badge,
        // Someone banned, or in an organization now, has no name for other people.
        meets: sql<number>`(${meets(db, now)})`.mapWith(Boolean),
        // Their profile may be hidden, and then there's nothing to open.
        visible: sql<number>`(${visible(db, now)})`.mapWith(Boolean),
      })
      .from(user)
      .leftJoin(teamMember, and(eq(teamMember.userId, user.id), eq(teamMember.teamId, teamId)))
      .where(or(eq(user.id, row.ownerId), eq(teamMember.teamId, teamId)))
      .orderBy(sql`${user.id} <> ${row.ownerId}`, teamMember.createdAt, user.id),
    mine
      ? db
          .select({
            id: user.id,
            username: user.username,
            shown: sql<number>`(${and(visible(db, now), notBlocked(db, me))})`.mapWith(Boolean),
          })
          .from(teamInvite)
          .innerJoin(user, eq(user.id, teamInvite.userId))
          .where(eq(teamInvite.teamId, teamId))
          .orderBy(teamInvite.createdAt)
      : [],
    limitsOf(db, row.ownerId),
  ]);
  return {
    id: row.id,
    name: row.name,
    mine,
    /** The owner asked this person to take it over. */
    offered: row.handTo === me,
    most: limits.teamPeople,
    mostProjects: limits.teamProjects,
    people: members.map((person) => ({
      id: mine ? person.id : null,
      username: person.meets || person.id === me ? person.username : null,
      color: person.meets ? colorOf(person.profile) : ("gray" as const),
      badge: person.meets ? readBadge(person.badge) : null,
      profile: person.visible,
      owner: person.id === row.ownerId,
      me: person.id === me,
      asked: mine && person.id === row.handTo,
    })),
    invites: invites.map(({ id, username, shown }) => ({ id, username: shown ? username : null })),
  };
}

export type TeamPage = Awaited<ReturnType<typeof teamPage>>;

/** The same answer for a name nobody has, a hidden profile, and a block, so it tells nothing. */
const NOBODY =
  "You can't invite that person. Check the username. If it's right, their profile may be hidden.";

/** Everyone that `invite` takes now, for the username field. */
export async function whoToInvite(db: Database, me: string, teamId: string, now = Date.now()) {
  const row = await owned(db, me, teamId, now);
  await mustMeet(db, me, now);
  return and(
    ne(user.id, me),
    visible(db, now),
    notBlocked(db, me),
    notExists(
      db
        .select(one)
        .from(teamMember)
        .where(and(eq(teamMember.teamId, row.id), eq(teamMember.userId, user.id))),
    ),
    notExists(
      db
        .select(one)
        .from(teamInvite)
        .where(and(eq(teamInvite.teamId, row.id), eq(teamInvite.userId, user.id))),
    ),
  );
}

/** Everyone in the team that `offerTeam` takes now. */
export async function whoToOffer(db: Database, me: string, teamId: string, now = Date.now()) {
  const row = await owned(db, me, teamId, now);
  return and(
    ne(user.id, me),
    meets(db, now),
    notBlocked(db, me),
    exists(
      db
        .select(one)
        .from(teamMember)
        .where(and(eq(teamMember.teamId, row.id), eq(teamMember.userId, user.id))),
    ),
  );
}

/** `offerTeam` with a username, which has the same answer for everyone who can't take it. */
export async function offerTeamTo(
  db: Database,
  me: string,
  teamId: string,
  username: string,
  now = Date.now(),
) {
  const [person] = await db
    .select({ id: user.id })
    .from(user)
    .where(and(eq(user.username, username), await whoToOffer(db, me, teamId, now)));
  if (!person) throw new PageError(404, "Pick someone in the team.");
  await offerTeam(db, me, teamId, person.id, now);
}

const full = (most: number) =>
  new PageError(
    409,
    `A team can have ${most} people on its owner's plan, with the owner and open invitations.`,
  );

export async function invite(
  db: Database,
  me: string,
  teamId: string,
  username: string,
  now = Date.now(),
) {
  const row = await owned(db, me, teamId, now);
  await mustMeet(db, me, now);
  const { teamPeople: most } = await limitsOf(db, me);
  if (!(await takeTurn(db, me, "team-invite", INVITES_A_DAY, now))) throw tooOften();
  const [person] = await db
    .select({
      id: user.id,
      inIt: sql<number>`exists (select 1 from ${teamMember} where ${teamMember.teamId} = ${teamId}
        and ${teamMember.userId} = ${user.id})`.mapWith(Boolean),
      invited:
        sql<number>`exists (select 1 from ${teamInvite} where ${teamInvite.teamId} = ${teamId}
        and ${teamInvite.userId} = ${user.id})`.mapWith(Boolean),
    })
    .from(user)
    .where(and(eq(user.username, username), visible(db, now), notBlocked(db, me)));
  if (person?.id === me || person?.inIt) throw new PageError(409, "They're in the team already.");
  if (!person) throw new PageError(404, NOBODY);
  if (person.invited) throw new PageError(409, "They have an invitation already.");
  // Everything is asked again in the statement that writes, because it may have changed meanwhile.
  const added = await db
    .insert(teamInvite)
    .select(
      db
        .select({
          teamId: team.id,
          userId: sql<string>`${person.id}`.as("user_id"),
          invitedBy: team.ownerId,
          createdAt: sql<Date>`${now}`.as("created_at"),
        })
        .from(team)
        .where(
          and(
            eq(team.id, row.id),
            eq(team.ownerId, me),
            most === null ? undefined : sql`${people} + ${waiting} < ${most}`,
          ),
        ),
    )
    .onConflictDoNothing()
    .returning({ id: teamInvite.userId });
  if (!added.length) throw most === null ? gone() : full(most);
  await notify(db, { kind: "team-invite", userId: person.id, actorId: me, shareId: row.id, now });
}

export async function cancelInvite(
  db: Database,
  me: string,
  teamId: string,
  userId: string,
  now = Date.now(),
) {
  await owned(db, me, teamId, now);
  await db
    .delete(teamInvite)
    .where(and(eq(teamInvite.teamId, teamId), eq(teamInvite.userId, userId)));
}

/** From the team's owner of today, who isn't banned and hasn't blocked them or been blocked. */
const goodInvite = (db: Database, me: string, now: number) =>
  and(
    eq(teamInvite.userId, me),
    exists(
      db
        .select(one)
        .from(team)
        .where(and(eq(team.id, teamInvite.teamId), eq(team.ownerId, teamInvite.invitedBy))),
    ),
    exists(
      db
        .select(one)
        .from(user)
        .where(and(eq(user.id, teamInvite.invitedBy), meets(db, now), notBlocked(db, me))),
    ),
  );

export async function invitesOf(db: Database, me: string, now = Date.now()) {
  if (!(await mayMeet(db, me, now))) return [];
  const rows = await db
    .select({ id: team.id, name: team.name, from: owner.username, people })
    .from(teamInvite)
    .innerJoin(team, eq(team.id, teamInvite.teamId))
    .innerJoin(owner, eq(owner.id, teamInvite.invitedBy))
    .where(goodInvite(db, me, now))
    .orderBy(desc(teamInvite.createdAt));
  return rows.map((row) => ({ ...row, from: row.from! }));
}

export async function answerInvite(
  db: Database,
  me: string,
  teamId: string,
  accept: boolean,
  now = Date.now(),
) {
  const mine = and(eq(teamInvite.teamId, teamId), eq(teamInvite.userId, me));
  if (!accept) {
    await db.delete(teamInvite).where(mine);
    return;
  }
  await mustMeet(db, me, now);
  const [found] = await db
    .select({ ownerId: team.ownerId })
    .from(teamInvite)
    .innerJoin(team, eq(team.id, teamInvite.teamId))
    .where(and(mine, goodInvite(db, me, now)));
  if (!found) throw new PageError(404, "This invitation isn't there anymore.");
  const { teamPeople: most } = await limitsOf(db, found.ownerId);
  const joined = await db
    .insert(teamMember)
    .select(
      db
        .select({
          teamId: team.id,
          userId: sql<string>`${me}`.as("user_id"),
          createdAt: sql<Date>`${now}`.as("created_at"),
        })
        .from(team)
        .where(
          and(
            eq(team.id, teamId),
            exists(
              db
                .select(one)
                .from(teamInvite)
                .where(and(mine, goodInvite(db, me, now))),
            ),
            most === null ? undefined : sql`${people} < ${most}`,
          ),
        ),
    )
    .onConflictDoNothing()
    .returning({ id: teamMember.userId });
  if (!joined.length)
    throw new PageError(409, "This team is full. Its owner has to make room before you can join.");
  await db.delete(teamInvite).where(mine);
}

async function dropMember(
  db: Database,
  studio: TeamsInStudio,
  teamId: string,
  userId: string,
  now: number,
) {
  await db
    .delete(teamMember)
    .where(and(eq(teamMember.teamId, teamId), eq(teamMember.userId, userId)));
  await db
    .update(team)
    .set({ handTo: null, updatedAt: new Date(now) })
    .where(and(eq(team.id, teamId), eq(team.handTo, userId)));
  // They're out either way: the studio asks this site who is in a team.
  if (!(await studio.leave(teamId, userId)))
    console.error("The studio didn't end the links of someone who left a team.");
}

export async function leaveTeam(
  db: Database,
  studio: TeamsInStudio,
  me: string,
  teamId: string,
  now = Date.now(),
) {
  const [row] = await db.select({ ownerId: team.ownerId }).from(team).where(eq(team.id, teamId));
  if (row?.ownerId === me)
    throw new PageError(409, "Hand the team to someone else first, or delete it.");
  await dropMember(db, studio, teamId, me, now);
}

export async function removeMember(
  db: Database,
  studio: TeamsInStudio,
  me: string,
  teamId: string,
  userId: string,
  now = Date.now(),
) {
  await owned(db, me, teamId, now);
  if (userId === me) throw new PageError(409, "The owner can't be removed.");
  await dropMember(db, studio, teamId, userId, now);
}

/** Asks someone in the team to take it over, or takes that back with null. */
export async function offerTeam(
  db: Database,
  me: string,
  teamId: string,
  userId: string | null,
  now = Date.now(),
) {
  await owned(db, me, teamId, now);
  if (userId !== null) {
    if (!(await takeTurn(db, me, "team-invite", INVITES_A_DAY, now))) throw tooOften();
    const [person] = await db
      .select({ id: teamMember.userId })
      .from(teamMember)
      .innerJoin(user, eq(user.id, teamMember.userId))
      .where(
        and(
          eq(teamMember.teamId, teamId),
          eq(teamMember.userId, userId),
          ne(teamMember.userId, me),
          meets(db, now),
          notBlocked(db, me),
        ),
      );
    if (!person) throw new PageError(404, "Pick someone in the team.");
  }
  await db
    .update(team)
    .set({ handTo: userId, updatedAt: new Date(now) })
    .where(and(eq(team.id, teamId), eq(team.ownerId, me)));
  if (userId !== null)
    await notify(db, { kind: "team-owner", userId, actorId: me, shareId: teamId, now });
}

/** The new owner's storage has to have room for all of it. The person before stays in the team. */
export async function answerOffer(
  db: Database,
  studio: TeamsInStudio,
  me: string,
  teamId: string,
  accept: boolean,
  now = Date.now(),
) {
  const row = await find(db, me, teamId, now);
  if (row.handTo !== me) throw new PageError(404, "The owner took this back.");
  const offered = and(eq(team.id, teamId), eq(team.handTo, me), eq(team.ownerId, row.ownerId));
  if (!accept) {
    await db
      .update(team)
      .set({ handTo: null, updatedAt: new Date(now) })
      .where(offered);
    return;
  }
  await mustMeet(db, me, now);
  const { plan } = await planFor(me);
  const fits = await studio.hand(teamId, me, plan.limits.storageMb);
  if (fits === null) throw noStudio();
  if (!fits)
    throw new PageError(
      409,
      "You don't have room in Sprocket Cloud for this team's projects. Delete some of yours, or change how your storage is split.",
    );
  // Before the change, when it means nothing yet, so they're never out of the team.
  await db
    .insert(teamMember)
    .values({ teamId, userId: row.ownerId, createdAt: new Date(now) })
    .onConflictDoNothing();
  const taken = await db
    .update(team)
    .set({ ownerId: me, handTo: null, updatedAt: new Date(now) })
    .where(offered)
    .returning({ id: team.id });
  if (!taken.length) {
    await studio.hand(teamId, row.ownerId);
    throw new PageError(409, "The owner took this back.");
  }
  // The new owner decides who else comes.
  await db.delete(teamInvite).where(eq(teamInvite.teamId, teamId));
}

/** Its projects go to its owner's trash first, and again after, for one that was saved meanwhile. */
export async function deleteTeam(
  db: Database,
  studio: TeamsInStudio,
  me: string,
  teamId: string,
  now = Date.now(),
) {
  await owned(db, me, teamId, now);
  if (!(await studio.drop(teamId))) throw noStudio();
  await db.delete(team).where(and(eq(team.id, teamId), eq(team.ownerId, me)));
  await studio.drop(teamId);
}

const forStudio = { id: team.id, name: team.name, ownerId: team.ownerId };

/** The teams whose projects someone may use, or none for an account that can't be in teams. */
export async function teamsForStudio(
  db: Database,
  userId: string,
  now = Date.now(),
): Promise<TeamForStudio[]> {
  return db
    .select({
      ...forStudio,
      // Null for someone banned, or in an organization now.
      owner: sql<string | null>`case when ${meets(db, now)} then ${user.username} end`,
    })
    .from(team)
    .innerJoin(user, eq(user.id, team.ownerId))
    .where(and(or(eq(team.ownerId, userId), isMember(db, userId)), canMeet(db, userId, now)))
    .orderBy(team.name, team.id);
}

/** One of them, with what its owner's plan allows, or null for someone who isn't in it. */
export async function teamForStudio(
  db: Database,
  userId: string,
  teamId: string,
  now = Date.now(),
): Promise<TeamRoom | null> {
  const found = (await teamsForStudio(db, userId, now)).find(({ id }) => id === teamId);
  if (!found) return null;
  const [{ plan }, limits] = await Promise.all([
    planFor(found.ownerId),
    limitsOf(db, found.ownerId),
  ]);
  return { ...found, storageMb: plan.limits.storageMb, projects: limits.teamProjects };
}

/** For the warning before someone deletes their account. */
export const ownedTeams = (db: Database, userId: string) =>
  db
    .select({ id: team.id, name: team.name, people })
    .from(team)
    .where(eq(team.ownerId, userId))
    .orderBy(team.name, team.id);

/** For Download My Data. */
export async function teamData(db: Database, userId: string) {
  const [teams, invitations] = await Promise.all([
    db
      .select({
        name: team.name,
        ownerId: team.ownerId,
        joined: teamMember.createdAt,
        made: team.createdAt,
      })
      .from(team)
      .leftJoin(teamMember, and(eq(teamMember.teamId, team.id), eq(teamMember.userId, userId)))
      .where(or(eq(team.ownerId, userId), eq(teamMember.userId, userId)))
      .orderBy(team.name),
    db
      .select({ team: team.name, at: teamInvite.createdAt })
      .from(teamInvite)
      .innerJoin(team, eq(team.id, teamInvite.teamId))
      .where(eq(teamInvite.userId, userId)),
  ]);
  return {
    teams: teams.map(({ name, ownerId, joined, made }) => ({
      name,
      owner: ownerId === userId,
      since: (joined ?? made).toISOString(),
    })),
    teamInvitations: invitations.map(({ team: name, at }) => ({
      team: name,
      at: at.toISOString(),
    })),
  };
}
