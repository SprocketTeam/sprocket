import {
  DOMAIN,
  planOf,
  TEAM_ID,
  type OrgRole,
  type TeamForStudio,
  type TeamRoom,
} from "@sprocket/course";

import { cleanLine, publicTextProblem } from "@sprocket/safety/text";
import { and, count, eq, exists, isNotNull, isNull, ne, notExists, sql } from "void/db";
import { alias } from "void/schema-d1";
import { member, organization, orgTeam, orgTeamMember, user } from "../../../db/schema.ts";
import { roleOf } from "../account/org.ts";
import { MOST_GROUPS, runs, teaches } from "../organizations/managed.ts";
import { readBadge } from "@sprocket/ui/lib/badges";
import { PageError } from "../pageError.ts";
import { MAX_TEAM_NAME } from "../teams/rules.ts";
import { colorOf, notBanned, notBlocked, takeTurn } from "./follows.ts";
import {
  among,
  insertFrom,
  mustBeApproved,
  mustBeIn,
  mustTeach,
  type Org,
  type OrgDatabase,
} from "./orgAccess.ts";
import type { TeamsInStudio } from "./teams.ts";

// Teams that belong to an organization (ADR 0109). Only its people are ever in one, and it stays
// when whoever made it leaves.

export const TEAMS_A_DAY = 200;
export const MOST_MEMBER_TEAMS = 10;
const INVITES_A_DAY = 50;

const gone = () => new PageError(404, "There's no team here.");
const tooOften = () => new PageError(429, "You did this too many times today. Try again tomorrow.");
const noStudio = () => new PageError(503, "Couldn't reach Sprocket Studio. Try again.");

function readName(typed: string) {
  const name = cleanLine(typed);
  if (!name) throw new PageError(400, "Enter a name.");
  if (name.length > MAX_TEAM_NAME)
    throw new PageError(400, `A team's name has at most ${MAX_TEAM_NAME} characters.`);
  const problem = publicTextProblem(name, "The team's name", DOMAIN);
  if (problem) throw new PageError(400, problem);
  return name;
}

interface Access {
  team: typeof orgTeam.$inferSelect;
  org: Org;
  role: OrgRole;
  /** In the team, and not only invited. */
  joined: boolean;
  invited: boolean;
  /** Admins manage every team, instructors the ones they're in, and a member the one they made. */
  manage: boolean;
}

const manages = (
  org: Pick<Org, "memberTeams">,
  team: { createdBy: string | null; byMember: boolean },
  role: OrgRole,
  me: string,
  joined: boolean,
) =>
  runs(role) ||
  (joined && (teaches(role) || (team.byMember && team.createdBy === me && org.memberTeams)));

async function access(db: OrgDatabase, me: string, teamId: string, now: number): Promise<Access> {
  const [row] = TEAM_ID.test(teamId)
    ? await db
        .select({
          team: orgTeam,
          org: organization,
          role: member.role,
          there: orgTeamMember.userId,
          joinedAt: orgTeamMember.joinedAt,
        })
        .from(orgTeam)
        .innerJoin(organization, eq(organization.id, orgTeam.organizationId))
        .innerJoin(member, and(eq(member.organizationId, organization.id), eq(member.userId, me)))
        .innerJoin(user, eq(user.id, me))
        .leftJoin(
          orgTeamMember,
          and(eq(orgTeamMember.teamId, orgTeam.id), eq(orgTeamMember.userId, me)),
        )
        .where(
          and(
            eq(orgTeam.id, teamId),
            eq(organization.status, "approved"),
            notBanned(db, now, user.id),
          ),
        )
    : [];
  if (!row) throw gone();
  const role = roleOf(row.role);
  const joined = !!row.joinedAt;
  if (!row.there && !runs(role)) throw gone();
  return {
    team: row.team,
    org: row.org,
    role,
    joined,
    invited: !!row.there && !joined,
    manage: manages(row.org, row.team, role, me, joined),
  };
}

async function managed(db: OrgDatabase, me: string, teamId: string, now: number) {
  const found = await access(db, me, teamId, now);
  if (!found.manage) throw new PageError(403, "Only the people who manage this team can do this.");
  return found;
}

export interface Group {
  name: string;
  /** User IDs, without whoever makes it. */
  people: string[];
}

/** Several teams at once, with people in them. No invitations: it's the organization's own people. */
export async function createGroups(
  db: OrgDatabase,
  me: string,
  organizationId: string,
  groups: Group[],
  now = Date.now(),
): Promise<string[]> {
  const { org } = await mustTeach(db, organizationId, me);
  mustBeApproved(org);
  if (!groups.length) throw new PageError(400, "Make at least one team.");
  if (groups.length > MOST_GROUPS)
    throw new PageError(400, `Make at most ${MOST_GROUPS} teams at a time.`);
  const named = groups.map((group) => ({
    id: crypto.randomUUID(),
    name: readName(group.name),
    people: [...new Set([me, ...group.people])],
  }));
  await mustAllBeIn(
    db,
    org.id,
    named.flatMap(({ people }) => people),
  );
  for (const _ of named)
    if (!(await takeTurn(db, me, "org-team", TEAMS_A_DAY, now))) throw tooOften();
  // One statement for each table, with the lists in one value.
  await db.batch([
    insertFrom(
      db,
      orgTeam,
      {
        id: sql`json_extract(value, '$.id')`,
        organizationId: org.id,
        name: sql`json_extract(value, '$.name')`,
        createdBy: me,
        createdAt: now,
        updatedAt: now,
      },
      sql`from json_each(${JSON.stringify(named.map(({ id, name }) => ({ id, name })))})`,
    ),
    putIn(
      db,
      org.id,
      named.flatMap(({ id, people }) => people.map((person) => ({ team: id, person }))),
      now,
    ),
  ]);
  return named.map(({ id }) => id);
}

/** Asks in the same statement whether each one is still in the organization. */
const putIn = (
  db: OrgDatabase,
  organizationId: string,
  pairs: { team: string; person: string }[],
  now: number,
) =>
  insertFrom(
    db,
    orgTeamMember,
    {
      teamId: sql`json_extract(value, '$.team')`,
      userId: sql`json_extract(value, '$.person')`,
      joinedAt: now,
      createdAt: now,
    },
    sql`from json_each(${JSON.stringify(pairs)})
      where exists (select 1 from ${member} where ${member.organizationId} = ${organizationId}
        and ${member.userId} = json_extract(value, '$.person'))`,
  ).onConflictDoUpdate({
    target: [orgTeamMember.teamId, orgTeamMember.userId],
    set: { joinedAt: sql`coalesce(${orgTeamMember.joinedAt}, ${now})` },
  });

async function mustAllBeIn(db: OrgDatabase, organizationId: string, ids: string[]) {
  const all = [...new Set(ids)];
  const [row] = await db
    .select({ n: count() })
    .from(member)
    .where(and(eq(member.organizationId, organizationId), among(member.userId, all)));
  if ((row?.n ?? 0) !== all.length)
    throw new PageError(404, "Pick people in the organization. Refresh the page and try again.");
}

/** A member's own team, when the organization lets them. */
export async function createMemberTeam(
  db: OrgDatabase,
  me: string,
  organizationId: string,
  typed: string,
  now = Date.now(),
): Promise<string> {
  const { org } = await mustBeIn(db, organizationId, me);
  mustBeApproved(org);
  if (!org.memberTeams)
    throw new PageError(403, "Only instructors and admins make teams in this organization.");
  const name = readName(typed);
  const [mine] = await db
    .select({ n: count() })
    .from(orgTeam)
    .where(
      and(
        eq(orgTeam.organizationId, org.id),
        eq(orgTeam.createdBy, me),
        eq(orgTeam.byMember, true),
      ),
    );
  if ((mine?.n ?? 0) >= MOST_MEMBER_TEAMS)
    throw new PageError(409, `You can make ${MOST_MEMBER_TEAMS} teams. Delete one first.`);
  if (!(await takeTurn(db, me, "org-team", TEAMS_A_DAY, now))) throw tooOften();
  const id = crypto.randomUUID();
  const at = new Date(now);
  await db.batch([
    db.insert(orgTeam).values({
      id,
      organizationId: org.id,
      name,
      createdBy: me,
      byMember: true,
      createdAt: at,
      updatedAt: at,
    }),
    db.insert(orgTeamMember).values({ teamId: id, userId: me, joinedAt: at, createdAt: at }),
  ]);
  return id;
}

export async function renameOrgTeam(
  db: OrgDatabase,
  me: string,
  teamId: string,
  typed: string,
  now = Date.now(),
) {
  const { team } = await managed(db, me, teamId, now);
  await db
    .update(orgTeam)
    .set({ name: readName(typed), updatedAt: new Date(now) })
    .where(eq(orgTeam.id, team.id));
}

/** Instructors and admins put people in. A member can only ask (`inviteToOrgTeam`). */
export async function addToOrgTeam(
  db: OrgDatabase,
  me: string,
  teamId: string,
  ids: string[],
  now = Date.now(),
) {
  const { team, org, role } = await managed(db, me, teamId, now);
  if (!teaches(role)) throw new PageError(403, "Invite them instead.");
  if (!ids.length) throw new PageError(400, "Pick people.");
  await mustAllBeIn(db, org.id, ids);
  await putIn(
    db,
    org.id,
    [...new Set(ids)].map((person) => ({ team: team.id, person })),
    now,
  );
}

/** One answer for everyone who can't be invited, so it doesn't say who is in the organization. */
const NOBODY = "You can't invite that person. Only people in the organization can join.";

const theirs = alias(orgTeamMember, "theirs");
const teamOfBoth = alias(orgTeam, "team_of_both");

/**
 * People for the username field. A member gets no list of the organization (`orgPage`), so theirs
 * has only the people they're in another of its teams with. `inviteToOrgTeam` takes anyone in it.
 */
export async function whoToInviteToOrgTeam(
  db: OrgDatabase,
  me: string,
  teamId: string,
  now = Date.now(),
) {
  const { team, org, role } = await managed(db, me, teamId, now);
  const here = db
    .select({ one: sql`1` })
    .from(member)
    .where(and(eq(member.organizationId, org.id), eq(member.userId, user.id)));
  const there = db
    .select({ one: sql`1` })
    .from(orgTeamMember)
    .where(and(eq(orgTeamMember.teamId, team.id), eq(orgTeamMember.userId, user.id)));
  const together = db
    .select({ one: sql`1` })
    .from(theirs)
    .innerJoin(
      teamOfBoth,
      and(eq(teamOfBoth.id, theirs.teamId), eq(teamOfBoth.organizationId, org.id)),
    )
    .innerJoin(
      orgTeamMember,
      and(
        eq(orgTeamMember.teamId, theirs.teamId),
        eq(orgTeamMember.userId, me),
        isNotNull(orgTeamMember.joinedAt),
      ),
    )
    .where(and(eq(theirs.userId, user.id), isNotNull(theirs.joinedAt)));
  return and(
    ne(user.id, me),
    exists(here),
    notExists(there),
    teaches(role) ? undefined : exists(together),
    notBanned(db, now, user.id),
    notBlocked(db, me),
  );
}

export async function inviteToOrgTeam(
  db: OrgDatabase,
  me: string,
  teamId: string,
  username: string,
  now = Date.now(),
) {
  const { team, org } = await managed(db, me, teamId, now);
  if (!(await takeTurn(db, me, "team-invite", INVITES_A_DAY, now))) throw tooOften();
  const [person] = await db
    .select({ id: user.id })
    .from(user)
    .innerJoin(member, and(eq(member.userId, user.id), eq(member.organizationId, org.id)))
    .where(and(eq(user.username, username), notBanned(db, now, user.id), notBlocked(db, me)));
  if (!person) throw new PageError(404, NOBODY);
  const added = await db
    .insert(orgTeamMember)
    .values({ teamId: team.id, userId: person.id, createdAt: new Date(now) })
    .onConflictDoNothing()
    .returning({ id: orgTeamMember.userId });
  if (!added.length) throw new PageError(409, "They're in the team or have an invitation already.");
}

export async function answerOrgTeam(
  db: OrgDatabase,
  me: string,
  teamId: string,
  accept: boolean,
  now = Date.now(),
) {
  const { invited } = await access(db, me, teamId, now);
  if (!invited) throw new PageError(404, "This invitation isn't there anymore.");
  const mine = and(
    eq(orgTeamMember.teamId, teamId),
    eq(orgTeamMember.userId, me),
    isNull(orgTeamMember.joinedAt),
  );
  if (accept)
    await db
      .update(orgTeamMember)
      .set({ joinedAt: new Date(now) })
      .where(mine);
  else await db.delete(orgTeamMember).where(mine);
}

const drop = (db: OrgDatabase, teamId: string, userId: string) =>
  db
    .delete(orgTeamMember)
    .where(and(eq(orgTeamMember.teamId, teamId), eq(orgTeamMember.userId, userId)));

/** Their work stays in the team. */
export async function removeFromOrgTeam(
  db: OrgDatabase,
  me: string,
  teamId: string,
  userId: string,
  now = Date.now(),
) {
  const { team, role } = await managed(db, me, teamId, now);
  if (userId === me) throw new PageError(409, "Leave the team instead.");
  if (!teaches(role)) {
    const [them] = await db
      .select({ role: member.role })
      .from(member)
      .where(and(eq(member.organizationId, team.organizationId), eq(member.userId, userId)));
    if (them && teaches(roleOf(them.role)))
      throw new PageError(403, "You can't remove an instructor or an admin.");
  }
  await drop(db, team.id, userId);
}

/** Someone put in a group by an instructor stays until the instructor takes them out. */
export async function leaveOrgTeam(db: OrgDatabase, me: string, teamId: string, now = Date.now()) {
  const { team, role, joined } = await access(db, me, teamId, now);
  if (!joined) throw gone();
  if (!team.byMember && !teaches(role))
    throw new PageError(403, "An instructor put you in this team. Ask them to take you out.");
  await drop(db, team.id, me);
}

/** Its projects go to the trash of whoever deletes it, because nobody else can open the team's anymore. */
export async function deleteOrgTeam(
  db: OrgDatabase,
  studio: TeamsInStudio,
  me: string,
  teamId: string,
  now = Date.now(),
) {
  const { team } = await managed(db, me, teamId, now);
  const drop = async () => (await studio.hand(team.id, me)) && (await studio.drop(team.id));
  if (!(await drop())) throw noStudio();
  await db.delete(orgTeam).where(eq(orgTeam.id, team.id));
  // Again, for a project that was saved meanwhile.
  await drop();
}

/** How many teams an organization has, because they're deleted before it is. */
export async function orgTeamCount(db: OrgDatabase, organizationId: string) {
  const [row] = await db
    .select({ n: count() })
    .from(orgTeam)
    .where(eq(orgTeam.organizationId, organizationId));
  return row?.n ?? 0;
}

/** Some of an organization's teams, for an owner who closes it. True when none are left. */
export async function dropOrgTeams(
  db: OrgDatabase,
  studio: TeamsInStudio,
  me: string,
  organizationId: string,
  most: number,
): Promise<boolean> {
  const { role } = await mustBeIn(db, organizationId, me);
  if (role !== "owner") throw new PageError(403, "Only an owner can delete the organization.");
  const teams = await db
    .select({ id: orgTeam.id })
    .from(orgTeam)
    .where(eq(orgTeam.organizationId, organizationId))
    .limit(most + 1);
  for (const { id } of teams.slice(0, most)) {
    // Not `deleteOrgTeam`, which needs an approved organization.
    const drop = async () => (await studio.hand(id, me)) && (await studio.drop(id));
    if (!(await drop())) throw noStudio();
    await db.delete(orgTeam).where(eq(orgTeam.id, id));
    await drop();
  }
  return teams.length <= most;
}

const people = sql<number>`(select count(*) from ${orgTeamMember}
  where ${orgTeamMember.teamId} = ${orgTeam.id} and ${orgTeamMember.joinedAt} is not null)`;

/** Whether someone has any use for the Teams page through an organization. */
export async function inOrganization(db: Pick<OrgDatabase, "select">, userId: string) {
  const [row] = await db
    .select({ id: member.id })
    .from(member)
    .innerJoin(organization, eq(organization.id, member.organizationId))
    .where(and(eq(member.userId, userId), eq(organization.status, "approved")))
    .limit(1);
  return !!row;
}

/** Each organization someone is in, with the teams they may look at there. */
export async function orgTeamsWith(db: OrgDatabase, me: string, now = Date.now()) {
  const orgs = await db
    .select({ org: organization, role: member.role })
    .from(member)
    .innerJoin(organization, eq(organization.id, member.organizationId))
    .innerJoin(user, eq(user.id, member.userId))
    .where(
      and(eq(member.userId, me), eq(organization.status, "approved"), notBanned(db, now, user.id)),
    )
    .orderBy(organization.name);
  return Promise.all(
    orgs.map(async ({ org, role: has }) => {
      const role = roleOf(has);
      const rows = await db
        .select({
          id: orgTeam.id,
          name: orgTeam.name,
          people,
          there: orgTeamMember.userId,
          joinedAt: orgTeamMember.joinedAt,
        })
        .from(orgTeam)
        .leftJoin(
          orgTeamMember,
          and(eq(orgTeamMember.teamId, orgTeam.id), eq(orgTeamMember.userId, me)),
        )
        .where(
          and(
            eq(orgTeam.organizationId, org.id),
            runs(role) ? undefined : isNotNull(orgTeamMember.userId),
          ),
        )
        .orderBy(orgTeam.name, orgTeam.id);
      return {
        id: org.id,
        name: org.name,
        teaches: teaches(role),
        creates: teaches(role) || org.memberTeams,
        teams: rows.map(({ there, joinedAt, ...team }) => ({
          ...team,
          joined: !!joinedAt,
          invited: !!there && !joinedAt,
        })),
      };
    }),
  );
}

/** One team, for its page. Emails and IDs only for instructors and admins, who have them in People. */
export async function orgTeamPage(db: OrgDatabase, me: string, teamId: string, now = Date.now()) {
  const { team, org, role, joined, invited, manage } = await access(db, me, teamId, now);
  const rows = await db
    .select({
      id: user.id,
      username: user.username,
      email: user.email,
      profile: user.profile,
      badge: user.badge,
      role: member.role,
      joinedAt: orgTeamMember.joinedAt,
      ok: sql<number>`(${notBanned(db, now, user.id)})`.mapWith(Boolean),
    })
    .from(orgTeamMember)
    .innerJoin(user, eq(user.id, orgTeamMember.userId))
    .innerJoin(member, and(eq(member.userId, user.id), eq(member.organizationId, org.id)))
    .where(eq(orgTeamMember.teamId, team.id))
    .orderBy(isNull(orgTeamMember.joinedAt), user.username);
  const seesEmails = teaches(role);
  return {
    me,
    id: team.id,
    name: team.name,
    organization: org.name,
    organizationId: org.id,
    joined,
    invited,
    manage,
    teaches: seesEmails,
    leaves: joined && (team.byMember || seesEmails),
    people: rows
      .filter((row) => row.joinedAt || manage)
      .map((row) => ({
        id: manage ? row.id : null,
        username: row.ok || row.id === me ? row.username : null,
        email: seesEmails ? row.email : null,
        color: row.ok ? colorOf(row.profile) : ("gray" as const),
        badge: row.ok ? readBadge(row.badge) : null,
        teaches: teaches(roleOf(row.role)),
        me: row.id === me,
        invited: !row.joinedAt,
      })),
  };
}

export type OrgTeamPage = Awaited<ReturnType<typeof orgTeamPage>>;

/** Who an instructor or an admin can put in a team. */
export async function orgRoster(db: OrgDatabase, me: string, organizationId: string) {
  const { org } = await mustTeach(db, organizationId, me);
  const rows = await db
    .select({ id: user.id, username: user.username, email: user.email, role: member.role })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .where(eq(member.organizationId, org.id))
    .orderBy(user.email);
  return {
    id: org.id,
    name: org.name,
    people: rows
      .filter(({ id }) => id !== me)
      .map(({ role, username, ...row }) => ({
        ...row,
        username: username ?? "",
        teaches: teaches(roleOf(role)),
      })),
  };
}

/** What the studio's server needs to know about one. `ownerId` is the organization's ID, whose storage it uses. */
export interface OrgTeamForStudio extends TeamForStudio {
  organization: true;
  manage: boolean;
}

/** Only for people in the team. An admin who wants to open its projects adds themselves, so the others see it. */
export async function orgTeamsForStudio(
  db: OrgDatabase,
  userId: string,
  now = Date.now(),
): Promise<(OrgTeamForStudio & { storageMb: number })[]> {
  const rows = await db
    .select({ team: orgTeam, org: organization, role: member.role })
    .from(orgTeamMember)
    .innerJoin(orgTeam, eq(orgTeam.id, orgTeamMember.teamId))
    .innerJoin(organization, eq(organization.id, orgTeam.organizationId))
    .innerJoin(member, and(eq(member.organizationId, organization.id), eq(member.userId, userId)))
    .innerJoin(user, eq(user.id, orgTeamMember.userId))
    .where(
      and(
        eq(orgTeamMember.userId, userId),
        isNotNull(orgTeamMember.joinedAt),
        eq(organization.status, "approved"),
        notBanned(db, now, user.id),
      ),
    )
    .orderBy(orgTeam.name, orgTeam.id);
  return rows.map(({ team, org, role }) => ({
    id: team.id,
    name: team.name,
    ownerId: org.id,
    owner: org.name,
    organization: true,
    manage: manages(org, team, roleOf(role), userId, true),
    storageMb: planOf(org.plan).limits.storageMb,
  }));
}

export async function orgTeamForStudio(
  db: OrgDatabase,
  userId: string,
  teamId: string,
  now = Date.now(),
): Promise<(TeamRoom & OrgTeamForStudio) | null> {
  const found = (await orgTeamsForStudio(db, userId, now)).find(({ id }) => id === teamId);
  return found ? { ...found, projects: null } : null;
}

/** For Download My Data. */
export async function orgTeamData(db: Pick<OrgDatabase, "select">, userId: string) {
  const rows = await db
    .select({
      name: orgTeam.name,
      organization: organization.name,
      joinedAt: orgTeamMember.joinedAt,
      createdAt: orgTeamMember.createdAt,
    })
    .from(orgTeamMember)
    .innerJoin(orgTeam, eq(orgTeam.id, orgTeamMember.teamId))
    .innerJoin(organization, eq(organization.id, orgTeam.organizationId))
    .where(eq(orgTeamMember.userId, userId))
    .orderBy(orgTeam.name);
  return rows.map(({ joinedAt, createdAt, ...row }) => ({
    ...row,
    invited: !joinedAt,
    since: (joinedAt ?? createdAt).toISOString(),
  }));
}
