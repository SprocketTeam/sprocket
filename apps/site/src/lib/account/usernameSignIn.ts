import { createServerFn } from "@tanstack/react-start";
import { db, eq } from "void/db";
import { PageError } from "#lib/pageError.ts";
import { getRequest } from "#lib/server/page.ts";
import { sessionOf } from "#lib/server/session.ts";
import { usernameSignInOffBy } from "#lib/server/usernamePolicy.ts";
import { user } from "../../../db/schema.ts";

export const setUsernameSignIn = createServerFn({ method: "POST" })
  .validator((on: unknown): unknown => on)
  .handler(async ({ data: on }) => {
    const session = await sessionOf(getRequest());
    if (!session) throw new PageError(401, "Sign in first.");
    if (session.user.ageGroup === "child" || typeof on !== "boolean")
      throw new PageError(400, "This account can't change that.");
    if (on && (await usernameSignInOffBy(db, session.user.id)))
      throw new PageError(403, "Your organization doesn't allow this.");
    await db.update(user).set({ usernameSignIn: on }).where(eq(user.id, session.user.id));
  });
