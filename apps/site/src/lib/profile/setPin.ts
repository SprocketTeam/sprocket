import { createServerFn } from "@tanstack/react-start";
import { db } from "void/db";
import { PageError } from "#lib/pageError.ts";
import { getRequest } from "#lib/server/page.ts";
import { pinProject, unpinProject, type PinAnswer } from "#lib/server/pins.ts";
import { sessionOf } from "#lib/server/session.ts";
import { listedProjects } from "#lib/server/studio.ts";
import { MOST_PINS } from "./pinned.ts";

const PROBLEMS: Record<Exclude<PinAnswer, "pinned">, [number, string]> = {
  refused: [403, "Your account can't pin projects."],
  often: [429, "You did this too many times today. Try again tomorrow."],
  offline: [503, "Couldn't reach Sprocket Studio. Try again."],
  gone: [404, "Pick a public project on your profile."],
  full: [409, `You can pin ${MOST_PINS} projects. Unpin one first.`],
};

export const setPin = createServerFn({ method: "POST" })
  .validator((data: { id: string; pinned: boolean }): unknown => data)
  .handler(async ({ data }) => {
    const me = (await sessionOf(getRequest()))?.user.id;
    if (!me) throw new PageError(401, "Sign in first.");
    const { id, pinned } = (data ?? {}) as Record<string, unknown>;
    if (typeof id !== "string" || typeof pinned !== "boolean")
      throw new PageError(400, "Pick a project.");
    if (!pinned) return unpinProject(db, me, id);
    const answer = await pinProject(db, listedProjects, me, id);
    if (answer !== "pinned") throw new PageError(...PROBLEMS[answer]);
  });
