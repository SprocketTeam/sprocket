import { createServerFn } from "@tanstack/react-start";
import { db } from "void/db";
import { PageError } from "#lib/pageError.ts";
import { getRequest, keepPrivate } from "#lib/server/page.ts";
import { sessionOf } from "#lib/server/session.ts";
import { staffOnly } from "#lib/server/staffOnly.ts";
import { findUsernames } from "#lib/server/usernameSearch.ts";
import { readScope, type UsernameScope } from "./usernameScope.ts";

export const searchUsernames = createServerFn()
  .validator((data: { scope: UsernameScope; text: string }): unknown => data)
  .handler(async ({ data }) => {
    keepPrivate();
    const { scope: asked, text } = (data ?? {}) as Record<string, unknown>;
    const session = await sessionOf(getRequest());
    if (!session) throw new PageError(401, "Sign in first.");
    const scope = readScope(asked);
    if (!scope) throw new PageError(400, "Say what the username is for.");
    if (scope.for === "new-staff") await staffOnly("elevated");
    if (scope.for === "user") await staffOnly("users");
    return findUsernames(db, session.user.id, scope, typeof text === "string" ? text : "");
  });
