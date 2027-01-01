import type { AuthContext, BetterAuthPlugin } from "better-auth";

import { APIError, createAuthEndpoint, sessionMiddleware } from "better-auth/api";
import * as z from "zod";
import type { Mail } from "./email.ts";
import { hashOf, newToken, TOKEN } from "./secrets.ts";

// Password resets and email verification (ADR 0083). Better Auth's own put the secret in an address
// that servers log, and one of them verifies as soon as a mail scanner opens it.

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
/** To one address a day. */
const MOST_LINKS = 5;

const token = z.string().regex(TOKEN);

export interface EmailLinkOptions {
  site: string;
  send: (mail: Mail) => Promise<void>;
  /** The account of someone who left an organization, by its email or the one they added (ADR 0109). */
  leaving: (email: string) => Promise<string | null>;
}

type Context = Pick<AuthContext, "adapter" | "internalAdapter">;

interface Row {
  id: string;
  expiresAt: Date;
}

interface For {
  userId: string;
  email: string;
}

const GONE = "This link doesn't work anymore. Get a new one.";
const refuse = (message: string) => new APIError("BAD_REQUEST", { message });

export function emailLinks({ site, send, leaving }: EmailLinkOptions) {
  const resetMail = (to: string, secret: string): Mail => ({
    kind: "password",
    to,
    subject: "Reset your Sprocket password",
    text: `Set a new password for your Sprocket account:
${site}/reset#${secret}

The link works once, for an hour. If you didn't ask for it, ignore this email. Your password stays the same.`,
  });

  const verifyMail = (to: string, username: string, secret: string): Mail => ({
    kind: "verify",
    to,
    subject: "Verify your email for Sprocket",
    text: `The Sprocket account "${username}" uses this email address. If it's yours, verify it:
${site}/verify#${secret}

The link works once, for a day. If you don't have this account, ignore this email.`,
  });

  /** Counts one more email to this address, or says that it had enough today. */
  async function tooMany({ adapter, internalAdapter }: Context, kind: string, email: string) {
    const identifier = `email-links:${kind}:${await hashOf(email)}`;
    const sent = await adapter.findMany<Row>({
      model: "verification",
      where: [{ field: "identifier", value: identifier }],
    });
    if (sent.filter((row) => new Date(row.expiresAt).getTime() > Date.now()).length >= MOST_LINKS)
      return true;
    await internalAdapter.createVerificationValue({
      identifier,
      value: "sent",
      expiresAt: new Date(Date.now() + DAY),
    });
    return false;
  }

  async function sendLink(
    { internalAdapter }: Context,
    kind: "reset" | "verify",
    who: For,
    lifetime: number,
    mail: (secret: string) => Mail,
  ) {
    const secret = newToken();
    const identifier = `email-${kind}:${await hashOf(secret)}`;
    await internalAdapter.createVerificationValue({
      identifier,
      value: JSON.stringify(who),
      expiresAt: new Date(Date.now() + lifetime),
    });
    try {
      await send(mail(secret));
    } catch (error) {
      console.error(`Couldn't send a ${kind} email.`, error);
      await internalAdapter.deleteVerificationByIdentifier(identifier);
      throw refuse(
        error instanceof Error && error.name === "MailFull"
          ? "Sprocket sent too many emails today. Try again tomorrow."
          : "Couldn't send the email. Try again.",
      );
    }
  }

  /** Uses up a link, and gives back its account if that still has the same email. */
  async function opened({ internalAdapter }: Context, kind: "reset" | "verify", secret: string) {
    const row = await internalAdapter.consumeVerificationValue(
      `email-${kind}:${await hashOf(secret)}`,
    );
    if (!row || new Date(row.expiresAt).getTime() <= Date.now()) throw refuse(GONE);
    const { userId, email } = JSON.parse(row.value) as For;
    const user = await internalAdapter.findUserById(userId);
    if (!user || (user.email !== email && (kind !== "reset" || (await leaving(email)) !== user.id)))
      throw refuse(GONE);
    return user;
  }

  return {
    id: "email-links",
    endpoints: {
      /** The same answer whether or not the address has an account with a password. */
      forgotPassword: createAuthEndpoint(
        "/password/forgot",
        { method: "POST", body: z.object({ email: z.string().trim().toLowerCase().max(320) }) },
        async (c) => {
          const { email } = c.body;
          const found = await c.context.internalAdapter.findUserByEmail(email, {
            includeAccounts: true,
          });
          // Without one, a link would add a password to an account that signs in with an organization.
          // Someone who left it may have no other way in.
          const userId = found?.accounts.some((a) => a.providerId === "credential" && a.password)
            ? found.user.id
            : await leaving(email);
          if (!userId) return c.json({ ok: true });
          if (await tooMany(c.context, "reset", email)) return c.json({ ok: true });
          await sendLink(c.context, "reset", { userId, email }, HOUR, (secret) =>
            resetMail(email, secret),
          );
          return c.json({ ok: true });
        },
      ),

      /** Never signs in: with two-factor authentication on, signing in still asks for the code. */
      resetPassword: createAuthEndpoint(
        "/password/reset",
        { method: "POST", body: z.object({ token, password: z.string() }) },
        async (c) => {
          const { internalAdapter, adapter, password } = c.context;
          const { minPasswordLength, maxPasswordLength } = password.config;
          if (c.body.password.length < minPasswordLength)
            throw refuse(`Use at least ${minPasswordLength} characters for the password.`);
          if (c.body.password.length > maxPasswordLength)
            throw refuse("That password is too long.");
          const user = await opened(c.context, "reset", c.body.token);
          const mine = [{ field: "userId", value: user.id }];
          // Whoever made the account never showed that the address is theirs, so what they added goes.
          if (!user.emailVerified) {
            for (const { id, providerId } of await internalAdapter.findAccounts(user.id))
              if (providerId !== "credential") await internalAdapter.deleteAccount(id);
            await adapter.deleteMany({ model: "passkey", where: mine });
            await adapter.deleteMany({ model: "twoFactor", where: mine });
          }
          const hash = await password.hash(c.body.password);
          const accounts = await internalAdapter.findAccounts(user.id);
          if (accounts.some((a) => a.providerId === "credential"))
            await internalAdapter.updatePassword(user.id, hash);
          else
            await internalAdapter.linkAccount({
              userId: user.id,
              providerId: "credential",
              accountId: user.id,
              password: hash,
            });
          await internalAdapter.updateUser(user.id, {
            ...(!user.emailVerified && { twoFactorEnabled: false }),
            emailVerified: true,
          });
          // The other links they asked for.
          await adapter.deleteMany({
            model: "verification",
            where: [
              { field: "identifier", operator: "starts_with", value: "email-reset:" },
              { field: "value", value: JSON.stringify({ userId: user.id, email: user.email }) },
            ],
          });
          await internalAdapter.deleteUserSessions(user.id);
          return c.json({ ok: true });
        },
      ),

      askToVerifyEmail: createAuthEndpoint(
        "/email/send-link",
        { method: "POST", use: [sessionMiddleware] },
        async (c) => {
          const { id, email, emailVerified, username } = c.context.session.user as {
            id: string;
            email: string;
            emailVerified: boolean;
            username?: string | null;
          };
          if (emailVerified) throw refuse("Your email is verified already.");
          if (await tooMany(c.context, "verify", email))
            throw refuse(
              "We sent you a few links already. Check your spam folder, or try again tomorrow.",
            );
          await sendLink(c.context, "verify", { userId: id, email }, DAY, (secret) =>
            verifyMail(email, username ?? "", secret),
          );
          return c.json({ ok: true });
        },
      ),

      confirmEmail: createAuthEndpoint(
        "/email/verify",
        { method: "POST", body: z.object({ token }) },
        async (c) => {
          const user = await opened(c.context, "verify", c.body.token);
          await c.context.internalAdapter.updateUser(user.id, { emailVerified: true });
          return c.json({ ok: true });
        },
      ),
    },
  } satisfies BetterAuthPlugin;
}
