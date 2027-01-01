import { createServerFn } from "@tanstack/react-start";
import { PageError } from "#lib/pageError.ts";
import { auth } from "#lib/server/auth.ts";
import { orProblem } from "#lib/server/bansSession.ts";
import { getRequest, keepPrivate } from "#lib/server/page.ts";

/** Makes another account that's signed in here the active one. The page loads again after it. */
export const switchTo = createServerFn({ method: "POST" })
  .validator((userId: string) => String(userId))
  .handler(async ({ data: userId }) => {
    keepPrivate();
    const { headers } = getRequest();
    const answer = await orProblem(auth().api.switchAccount({ headers, body: { userId } }));
    if ("problem" in answer) throw new PageError(403, answer.problem);
  });

/** Signs out of this account only. */
export const leave = createServerFn({ method: "POST" }).handler(async () => {
  keepPrivate();
  await auth().api.leaveAccount({ headers: getRequest().headers, body: { all: false } });
});

export const SIGN_OUT = "/signout";
export const SIGN_OUT_OF_ALL = "/signout?all";
