import { TEAM_ID } from "@sprocket/course";
import { createServerFn } from "@tanstack/react-start";
import { db } from "void/db";
import { tidyUsername } from "#lib/account/username.ts";
import { PageError } from "#lib/pageError.ts";
import { getRequest, keepPrivate } from "#lib/server/page.ts";
import { sessionOf } from "#lib/server/session.ts";
import {
  answerInvite,
  answerOffer,
  cancelInvite,
  createTeam,
  deleteTeam,
  invite,
  leaveTeam,
  offerTeam,
  offerTeamTo,
  ownedTeams,
  removeMember,
  renameTeam,
} from "#lib/server/teams.ts";
import { changeInStudio, teamsInStudio } from "#lib/server/teamsStudio.ts";

// Everything a team's pages can do. Each one goes by the session, and `server/teams.ts` checks what
// that person may do.

async function viewer(): Promise<string> {
  const session = await sessionOf(getRequest());
  if (!session) throw new PageError(401, "Sign in first.");
  return session.user.id;
}

const fields = (data: unknown) => (data ?? {}) as Record<string, unknown>;

function text(value: unknown, what: string): string {
  if (typeof value !== "string" || !value) throw new PageError(400, `Send ${what}.`);
  return value;
}

export const newTeam = createServerFn({ method: "POST" })
  .validator((data: { name: string; mb: number | null }): unknown => data)
  .handler(async ({ data }) => {
    const me = await viewer();
    const { name, mb } = fields(data);
    const id = await createTeam(db, me, typeof name === "string" ? name : "");
    if (mb !== null && mb !== undefined)
      try {
        await reserve(id, mb);
      } catch (error) {
        // Nothing is in it yet, so trying again doesn't leave a second team.
        await deleteTeam(db, teamsInStudio, me, id);
        throw error;
      }
    return { id };
  });

export type TeamChange =
  | { do: "rename"; name: string }
  | { do: "invite" | "offer-to"; username: string }
  | { do: "cancel-invite" | "remove" | "offer"; userId: string }
  | { do: "take-back" | "take" | "refuse" | "join" | "decline" | "leave" | "delete" };

export const changeTeam = createServerFn({ method: "POST" })
  .validator((data: TeamChange & { teamId: string }): unknown => data)
  .handler(async ({ data }) => {
    const me = await viewer();
    const asked = fields(data);
    const id = text(asked.teamId, "a team");
    if (!TEAM_ID.test(id)) throw new PageError(404, "There's no team here.");
    const person = () => text(asked.userId, "a person");
    switch (asked.do) {
      case "rename":
        return renameTeam(db, me, id, typeof asked.name === "string" ? asked.name : "");
      case "invite":
        return invite(db, me, id, tidyUsername(text(asked.username, "a username")));
      case "cancel-invite":
        return cancelInvite(db, me, id, person());
      case "remove":
        return removeMember(db, teamsInStudio, me, id, person());
      case "offer":
        return offerTeam(db, me, id, person());
      case "offer-to":
        return offerTeamTo(db, me, id, tidyUsername(text(asked.username, "a username")));
      case "take-back":
        return offerTeam(db, me, id, null);
      case "take":
      case "refuse":
        return answerOffer(db, teamsInStudio, me, id, asked.do === "take");
      case "join":
      case "decline":
        return answerInvite(db, me, id, asked.do === "join");
      case "leave":
        return leaveTeam(db, teamsInStudio, me, id);
      case "delete":
        return deleteTeam(db, teamsInStudio, me, id);
      default:
        throw new PageError(400, "Pick what to do.");
    }
  });

const PROJECT_ID = TEAM_ID;

/** Gives back its ID in the trash, for Undo. The studio checks the session and whose project it is. */
export const trashTeamProject = createServerFn({ method: "POST" })
  .validator((data: { teamId: string; projectId: string }): unknown => data)
  .handler(async ({ data }) => {
    await viewer();
    const { teamId, projectId } = fields(data);
    const [team, project] = [text(teamId, "a team"), text(projectId, "a project")];
    if (!TEAM_ID.test(team) || !PROJECT_ID.test(project))
      throw new PageError(404, "That isn't a project.");
    const { trash } = (await changeInStudio(
      getRequest(),
      `teams/${team}/projects/${project}`,
      "DELETE",
    )) as { trash?: string | null };
    return trash ?? null;
  });

/** The studio checks that it's their team, and that it fits. */
const reserve = (teamId: string, mb: unknown) =>
  changeInStudio(getRequest(), `storage?team=${teamId}`, "POST", { reserveMb: mb ?? null });

export const reserveStorage = createServerFn({ method: "POST" })
  .validator((data: { teamId: string; mb: number | null }): unknown => data)
  .handler(async ({ data }) => {
    await viewer();
    const { teamId, mb } = fields(data);
    const id = text(teamId, "a team");
    if (!TEAM_ID.test(id)) throw new PageError(404, "There's no team here.");
    await reserve(id, mb);
  });

/** For the warning before someone deletes their account. */
export const myTeams = createServerFn().handler(async () => {
  keepPrivate();
  return ownedTeams(db, await viewer());
});
