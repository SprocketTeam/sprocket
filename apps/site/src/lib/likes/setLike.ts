import { createServerFn } from "@tanstack/react-start";
import { db } from "void/db";
import { PageError } from "#lib/pageError.ts";
import { like, unlike, type LikeAnswer } from "#lib/server/likes.ts";
import { getRequest } from "#lib/server/page.ts";
import { sessionOf } from "#lib/server/session.ts";
import { askShared } from "#lib/server/sharedProjects.ts";
import { standingOf } from "#lib/server/standing.ts";

const PROBLEMS: Record<Exclude<LikeAnswer, "liked">, [number, string]> = {
  refused: [403, "Your account can't like projects."],
  often: [429, "Too many likes today. Try again tomorrow."],
  offline: [503, "Couldn't save your like. Try again in a while."],
  gone: [404, "This project isn't shared anymore."],
};

export const setLike = createServerFn({ method: "POST" })
  .validator(({ id, liked }: { id: string; liked: boolean }) => ({
    id: String(id),
    liked: liked === true,
  }))
  .handler(async ({ data: { id, liked } }) => {
    const session = await sessionOf(getRequest());
    if (!session) throw new PageError(401, "Sign in to like projects.");
    if (!liked) return unlike(db, session.user.id, id);
    const answer = await like({ db, ask: askShared, standing: standingOf }, session.user.id, id);
    if (answer !== "liked") throw new PageError(...PROBLEMS[answer]);
  });
