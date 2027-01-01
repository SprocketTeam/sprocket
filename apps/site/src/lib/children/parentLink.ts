import { createServerFn } from "@tanstack/react-start";
import { db } from "void/db";
import { PageError } from "#lib/pageError.ts";
import { canEmail, sendEmail } from "#lib/server/email.ts";
import { getRequest, keepPrivate } from "#lib/server/page.ts";
import {
  answerRequest,
  askParent,
  openRequest,
  refuseByToken,
  removeParent,
  removeTeen,
} from "#lib/server/parentLinks.ts";
import { sessionOf } from "#lib/server/session.ts";
import { siteOrigin } from "#lib/server/settings.ts";

// A teen's parent, who sees their lessons. Each one goes by the session or the emailed link, and
// `server/parentLinks.ts` checks what that person may do.

async function viewer(): Promise<string> {
  keepPrivate();
  const session = await sessionOf(getRequest());
  if (!session) throw new PageError(401, "Sign in first.");
  return session.user.id;
}

export const sendRequest = createServerFn({ method: "POST" })
  .validator((email: string) => String(email))
  .handler(async ({ data: email }) => {
    const me = await viewer();
    if (!canEmail()) throw new PageError(503, "Couldn't send the email. Try again.");
    await askParent(db, me, email, { send: sendEmail, site: siteOrigin() });
  });

export const endMyParent = createServerFn({ method: "POST" }).handler(async () =>
  removeParent(db, await viewer()),
);

export const endMyTeen = createServerFn({ method: "POST" })
  .validator((id: string) => String(id))
  .handler(async ({ data: id }) => removeTeen(db, await viewer(), id));

export const answerTeen = createServerFn({ method: "POST" })
  .validator(({ id, allow }: { id: string; allow: boolean }) => ({
    id: String(id),
    allow: allow === true,
  }))
  .handler(async ({ data: { id, allow } }) => answerRequest(db, await viewer(), id, allow));

/** Both work without an account: the secret in the link came to the parent's address. */
export const openLink = createServerFn({ method: "POST" })
  .validator((token: string) => String(token))
  .handler(async ({ data: token }) => {
    keepPrivate();
    const session = await sessionOf(getRequest());
    return openRequest(db, token, session?.user ?? null);
  });

export const refuseLink = createServerFn({ method: "POST" })
  .validator((token: string) => String(token))
  .handler(async ({ data: token }) => {
    keepPrivate();
    await refuseByToken(db, token);
  });
