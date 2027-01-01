import { ORG_ROLES } from "@sprocket/course";
import { createServerFn } from "@tanstack/react-start";
import { db } from "void/db";
import { PageError } from "#lib/pageError.ts";
import { readAgeCookie } from "#lib/server/age.ts";
import { auth, authSecret, emailRefused } from "#lib/server/auth.ts";
import { canEmail, sendEmail } from "#lib/server/email.ts";
import {
  answerAge,
  answerAsk,
  askToKeep,
  closeOrganization,
  confirmPersonalCode,
  joinOrganization,
  leaveOrganization,
  makePersonal,
  putBack,
  removePeople,
  sendPersonalCode,
  setEndDate,
  setOrgRules,
} from "#lib/server/managed.ts";
import { mailManaged } from "#lib/server/managedDaily.ts";
import {
  checkDomain,
  claimDomain,
  createAccounts,
  dropDomain,
  newSetupLink,
} from "#lib/server/orgAccounts.ts";
import { cancelOrgInvite, inviteToOrg } from "#lib/server/orgInvites.ts";
import {
  addToOrgTeam,
  answerOrgTeam,
  createGroups,
  createMemberTeam,
  deleteOrgTeam,
  dropOrgTeams,
  inviteToOrgTeam,
  leaveOrgTeam,
  orgRoster,
  removeFromOrgTeam,
  renameOrgTeam,
  type Group,
} from "#lib/server/orgTeams.ts";
import { getRequest, keepPrivate, originOf } from "#lib/server/page.ts";
import { requireOrganizations } from "#lib/server/session.ts";
import { accountLimit, siteOrigin } from "#lib/server/settings.ts";
import { pauseShares, syncShares } from "#lib/server/sharePause.ts";
import { roomLeft } from "#lib/server/signUpRoom.ts";
import { linkOrganization } from "#lib/server/setupLink.ts";
import { signUpsClosed } from "#lib/server/signUpSwitch.ts";
import { teamsInStudio } from "#lib/server/teamsStudio.ts";
import { txtRecords } from "#lib/server/txtRecords.ts";
import { tidyUsername } from "#lib/account/username.ts";
import { APPROVERS, LEAVING, MOST_GROUPS, type Approvers, type Leaving } from "./managed.ts";

// Everything the pages of an organization can do (ADR 0109). Each one goes by the session, isn't
// there while organizations are closed, and `server/` checks what that person may do.

const DAY = 24 * 60 * 60 * 1000;
/** The page sends someone to sign in again. */
export const NOT_FRESH = 428;

async function signedIn() {
  const session = await requireOrganizations(getRequest());
  if (!session) throw new PageError(401, "Sign in first.");
  return session;
}
const viewer = async () => (await signedIn()).user.id;

const fields = (data: unknown) => (data ?? {}) as Record<string, unknown>;
const text = (value: unknown) => (typeof value === "string" ? value : "");

function ids(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > 5000 || !value.every((id) => typeof id === "string"))
    throw new PageError(400, "Pick people.");
  return value;
}

/** A few at once hear about it now. The daily job does the rest. */
const NOW = 10;

async function tell(people: string[]) {
  if (people.length > NOW) return;
  const world = { db, send: sendEmail, origin: siteOrigin() };
  if (canEmail()) await mailManaged(world, people);
  for (const id of people) await syncShares(db, id, pauseShares);
}

export const joinOrg = createServerFn({ method: "POST" })
  .validator((data: { id: string; agreed: string | null }): unknown => data)
  .handler(async ({ data }) => {
    const me = await viewer();
    const { id, agreed } = fields(data);
    const slug = await joinOrganization(db, me, text(id), {
      agreed,
      age: await readAgeCookie(authSecret(), getRequest().headers.get("cookie"), Date.now()),
      pause: (userId) => pauseShares(userId, true),
    });
    return { slug };
  });

export type OrgChange =
  | { do: "leave" }
  | { do: "remove"; ids: string[] }
  | { do: "invite"; username: string; role: string }
  | { do: "cancel-invite"; id: string }
  | { do: "end"; ids: string[]; day: string | null }
  | { do: "put-back" | "approve" | "refuse"; userId: string }
  | {
      do: "rules";
      leaving: Leaving;
      leavingBy: Approvers;
      memberTeams: boolean;
      usernameSignIn: boolean;
    }
  | { do: "claim-domain"; domain: string }
  | { do: "check-domain" | "drop-domain" };

export const changeOrg = createServerFn({ method: "POST" })
  .validator((data: OrgChange & { organizationId: string }): unknown => data)
  .handler(async ({ data }) => {
    const me = await viewer();
    const asked = fields(data);
    const org = text(asked.organizationId);
    switch (asked.do) {
      case "leave":
        await leaveOrganization(db, me, org);
        return tell([me]);
      case "remove":
        return tell(await removePeople(db, me, org, ids(asked.ids)));
      case "invite":
        return inviteToOrg(db, me, org, tidyUsername(text(asked.username)), asked.role);
      case "cancel-invite":
        return cancelOrgInvite(db, me, org, text(asked.id));
      case "end":
        return setEndDate(db, me, org, ids(asked.ids), asked.day === null ? null : text(asked.day));
      case "put-back":
        return putBack(db, me, org, text(asked.userId));
      case "approve":
      case "refuse":
        return answerAsk(db, me, org, text(asked.userId), asked.do === "approve");
      case "rules": {
        const leaving = LEAVING.find((l) => l === asked.leaving);
        const leavingBy = APPROVERS.find((a) => a === asked.leavingBy);
        const { memberTeams, usernameSignIn } = asked;
        if (
          !leaving ||
          !leavingBy ||
          typeof memberTeams !== "boolean" ||
          typeof usernameSignIn !== "boolean"
        )
          throw new PageError(400, "Pick one of the choices.");
        return setOrgRules(db, me, org, { leaving, leavingBy, memberTeams, usernameSignIn });
      }
      case "claim-domain":
        return claimDomain(db, me, org, text(asked.domain));
      case "check-domain":
        return checkDomain(db, me, org, txtRecords);
      case "drop-domain":
        return dropDomain(db, me, org);
      default:
        throw new PageError(400, "Pick what to do.");
    }
  });

/** For the page where someone sets the first password of an account that an organization made. */
export const loadLinkOrganization = createServerFn({ method: "POST" })
  .validator((secret: string) => String(secret))
  .handler(({ data }) => {
    keepPrivate();
    return linkOrganization(db, data);
  });

/** One request can only ask the studio so often. */
const TEAMS_AT_ONCE = 8;

/** Deletes an organization's teams, a few with each call, and then the organization. The page calls it until it's done. */
export const closeOrg = createServerFn({ method: "POST" })
  .validator((data: { organizationId: string }): unknown => data)
  .handler(async ({ data }) => {
    const me = await viewer();
    const org = text(fields(data).organizationId);
    if (!(await dropOrgTeams(db, teamsInStudio, me, org, TEAMS_AT_ONCE))) return { done: false };
    await closeOrganization(db, me, org);
    return { done: true };
  });

const linkOf = (secret: string) => `${originOf()}/reset#${secret}`;

export const makeAccounts = createServerFn({ method: "POST" })
  .validator((data: { organizationId: string; emails: string[]; role: string }): unknown => data)
  .handler(async ({ data }) => {
    const me = await viewer();
    keepPrivate();
    const asked = fields(data);
    const role = ORG_ROLES.find((r) => r === asked.role);
    if (!role) throw new PageError(400, "Pick a role.");
    const made = await createAccounts(db, me, text(asked.organizationId), ids(asked.emails), role, {
      room: async () => roomLeft((await auth().$context).adapter, accountLimit()),
      closed: () => signUpsClosed(db),
      refused: emailRefused,
    });
    return made.map(({ email, secret, problem }) => ({
      email,
      problem,
      link: secret && linkOf(secret),
    }));
  });

export const setupLink = createServerFn({ method: "POST" })
  .validator((data: { organizationId: string; userId: string }): unknown => data)
  .handler(async ({ data }) => {
    const me = await viewer();
    keepPrivate();
    const { organizationId, userId } = fields(data);
    return { link: linkOf(await newSetupLink(db, me, text(organizationId), text(userId))) };
  });

// Someone's own account.

export type KeepChange =
  | { do: "age"; year: number; month: number }
  | { do: "code"; email: string }
  | { do: "confirm"; code: string }
  | { do: "ask" };

export const changeKeep = createServerFn({ method: "POST" })
  .validator((data: KeepChange): unknown => data)
  .handler(async ({ data }) => {
    const me = await viewer();
    const asked = fields(data);
    switch (asked.do) {
      case "age":
        return answerAge(db, me, asked);
      case "code":
        return sendPersonalCode(db, me, text(asked.email), {
          send: sendEmail,
          refused: emailRefused,
        });
      case "confirm":
        return confirmPersonalCode(db, me, text(asked.code));
      case "ask":
        return askToKeep(db, me);
      default:
        throw new PageError(400, "Pick what to do.");
    }
  });

/** Signs them out everywhere, also here. */
export const becomePersonal = createServerFn({ method: "POST" })
  .validator((data: { password: string | null }): unknown => data)
  .handler(async ({ data }) => {
    const { user, session } = await signedIn();
    // The same as for deleting the account: a session left open somewhere isn't enough.
    if (Date.now() - new Date(session.createdAt).getTime() > DAY)
      throw new PageError(NOT_FRESH, "Verify it's you first.");
    const { password } = fields(data);
    let hash: string | null = null;
    if (password !== null) {
      const { password: rules } = await auth().$context;
      const typed = text(password);
      if (typed.length < rules.config.minPasswordLength)
        throw new PageError(
          400,
          `Use at least ${rules.config.minPasswordLength} characters for the password.`,
        );
      if (typed.length > rules.config.maxPasswordLength)
        throw new PageError(400, "That password is too long.");
      hash = await rules.hash(typed);
    }
    await makePersonal(db, user.id, { password: hash, refused: emailRefused });
    await syncShares(db, user.id, pauseShares);
  });

// An organization's teams.

export const loadRoster = createServerFn()
  .validator((organizationId: string) => String(organizationId))
  .handler(async ({ data }) => {
    keepPrivate();
    return orgRoster(db, await viewer(), data);
  });

function groups(value: unknown): Group[] {
  if (!Array.isArray(value) || value.length > MOST_GROUPS)
    throw new PageError(400, `Make at most ${MOST_GROUPS} teams at a time.`);
  return value.map((group) => ({
    name: text(fields(group).name),
    people: ids(fields(group).people),
  }));
}

export const newGroups = createServerFn({ method: "POST" })
  .validator((data: { organizationId: string; groups: Group[] }): unknown => data)
  .handler(async ({ data }) => {
    const me = await viewer();
    const asked = fields(data);
    return { ids: await createGroups(db, me, text(asked.organizationId), groups(asked.groups)) };
  });

export const newMemberTeam = createServerFn({ method: "POST" })
  .validator((data: { organizationId: string; name: string }): unknown => data)
  .handler(async ({ data }) => {
    const me = await viewer();
    const { organizationId, name } = fields(data);
    return { id: await createMemberTeam(db, me, text(organizationId), text(name)) };
  });

export type OrgTeamChange =
  | { do: "rename"; name: string }
  | { do: "add"; ids: string[] }
  | { do: "invite"; username: string }
  | { do: "remove"; userId: string }
  | { do: "join" | "decline" | "leave" | "delete" };

export const changeOrgTeam = createServerFn({ method: "POST" })
  .validator((data: OrgTeamChange & { teamId: string }): unknown => data)
  .handler(async ({ data }) => {
    const me = await viewer();
    const asked = fields(data);
    const id = text(asked.teamId);
    switch (asked.do) {
      case "rename":
        return renameOrgTeam(db, me, id, text(asked.name));
      case "add":
        return addToOrgTeam(db, me, id, ids(asked.ids));
      case "invite":
        return inviteToOrgTeam(db, me, id, tidyUsername(text(asked.username)));
      case "remove":
        return removeFromOrgTeam(db, me, id, text(asked.userId));
      case "join":
      case "decline":
        return answerOrgTeam(db, me, id, asked.do === "join");
      case "leave":
        return leaveOrgTeam(db, me, id);
      case "delete":
        return deleteOrgTeam(db, teamsInStudio, me, id);
      default:
        throw new PageError(400, "Pick what to do.");
    }
  });
