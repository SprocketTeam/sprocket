import type { AuthContext, BetterAuthPlugin } from "better-auth";

import {
  APIError,
  createAuthEndpoint,
  freshSessionMiddleware,
  sessionMiddleware,
} from "better-auth/api";
import * as z from "zod";
import { activeBan, APPEALS } from "./bans.ts";
import { parentEmail } from "./childAccounts.ts";
import type { Mail } from "./email.ts";
import { hashOf, newToken, TOKEN } from "./secrets.ts";

// Password resets, email verification, and changing the email (ADR 0083). Better Auth's own put the
// secret in an address that servers log, and some of them work as soon as a mail scanner opens it.

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
/** To one address a day. */
const MOST_LINKS = 5;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const token = z.string().regex(TOKEN);
const address = z.string().trim().toLowerCase().max(320);

export interface EmailLinkOptions {
  site: string;
  send: (mail: Mail) => Promise<void>;
  /** The account of someone who left an organization, by its email or the one they added (ADR 0109). */
  leaving: (email: string) => Promise<string | null>;
  changing: {
    /** Whether nobody may use this address for an account: after a ban, or because it's staff's. */
    refused: (email: string) => Promise<boolean>;
    /** The organization whose email the account has, which only the organization can change. */
    managedBy: (userId: string) => Promise<string | null>;
  };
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

interface Change extends For {
  /** The address it changes to. */
  next: string;
}

interface Person {
  id: string;
  email: string;
  emailVerified: boolean;
  username?: string | null;
  ageGroup?: string | null;
}

const GONE = "This link doesn't work anymore. Get a new one.";
const NOT_THEIRS =
  "This link doesn't work anymore, or it's for another account. Get a new one in Account.";
const TAKEN = "This email has a Sprocket account already. Use another one.";
const MANY = "We sent you a few links already. Check your spam folder, or try again tomorrow.";
const refuse = (message: string, status: "BAD_REQUEST" | "FORBIDDEN" = "BAD_REQUEST") =>
  new APIError(status, { message });

/** Under the account, so a link works only for the one that asked. */
const changesOf = (userId: string) => `change:${userId}`;

export function emailLinks({ site, send, leaving, changing }: EmailLinkOptions) {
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

  const changeMail = (to: string, username: string, secret: string): Mail => ({
    kind: "verify",
    to,
    subject: "Confirm your new email for Sprocket",
    text: `The Sprocket account "${username}" wants to change its email to this address. If it's your account, confirm it:
${site}/new-email#${secret}

The link works once, for a day, in a browser where you're signed in to the account. If you didn't ask for it, ignore this email. Nothing changes.`,
  });

  const takenMail = (to: string): Mail => ({
    kind: "verify",
    to,
    subject: "You have a Sprocket account already",
    text: `Someone wanted to use this email for another Sprocket account. It has an account already, so it can't be used for a second one. If that was you, use another email. Otherwise, ignore this one.`,
  });

  const changedMail = (to: string, username: string): Mail => ({
    kind: "notice",
    to,
    subject: "Your Sprocket email was changed",
    text: `The Sprocket account "${username}" has a new email, and doesn't use this address anymore. Sign in with the new one.

If you didn't change it, write to ${APPEALS}. Don't reply to this email, because nobody reads the replies.`,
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

  async function deliver(mail: Mail) {
    try {
      await send(mail);
    } catch (error) {
      console.error(`Couldn't send a ${mail.kind} email.`, error);
      throw refuse(
        error instanceof Error && error.name === "MailFull"
          ? "Sprocket sent too many emails today. Try again tomorrow."
          : "Couldn't send the email. Try again.",
      );
    }
  }

  async function sendLink(
    { internalAdapter }: Context,
    /** `reset`, `verify`, or `changesOf` an account. */
    kind: string,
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
      await deliver(mail(secret));
    } catch (error) {
      await internalAdapter.deleteVerificationByIdentifier(identifier);
      throw error;
    }
  }

  /** Asked when they get the link, and again when they open it. */
  async function mustChange({ adapter }: Context, userId: string, next: string) {
    const organization = await changing.managedBy(userId);
    if (organization) throw refuse(`${organization} manages this account's email.`, "FORBIDDEN");
    // A ban remembers the address, so another one would be a way around it.
    if (await activeBan(adapter, userId))
      throw refuse("You can't change your email until you can share projects again.", "FORBIDDEN");
    if (await changing.refused(next)) throw refuse("This email can't be used.", "FORBIDDEN");
  }

  const dropChanges = ({ adapter }: Context, userId: string) =>
    adapter.deleteMany({
      model: "verification",
      where: [
        {
          field: "identifier",
          operator: "starts_with",
          value: `email-${changesOf(userId)}:`,
        },
      ],
    });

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
        { method: "POST", body: z.object({ email: address }) },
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
          if (await tooMany(c.context, "verify", email)) throw refuse(MANY);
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

      /** The same answer whether or not the address has an account: only its inbox learns that. */
      askToChangeEmail: createAuthEndpoint(
        "/email/change",
        { method: "POST", body: z.object({ email: address }), use: [freshSessionMiddleware] },
        async (c) => {
          const user = c.context.session.user as Person;
          const next = c.body.email;
          if (!EMAIL.test(next) || next.endsWith(".invalid"))
            throw refuse("Enter an email address.");
          if (next === user.email.toLowerCase()) throw refuse("That's your email already.");
          await mustChange(c.context, user.id, next);
          if (
            (await tooMany(c.context, "change-by", user.id)) ||
            (await tooMany(c.context, "change", next))
          )
            throw refuse(MANY);
          await dropChanges(c.context, user.id);
          if (await c.context.internalAdapter.findUserByEmail(next)) await deliver(takenMail(next));
          else {
            const change: Change = { userId: user.id, email: user.email, next };
            await sendLink(c.context, changesOf(user.id), change, DAY, (secret) =>
              changeMail(next, user.username ?? "", secret),
            );
          }
          return c.json({ ok: true });
        },
      ),

      /** Needs the account's own session, so nobody gives their address to someone else's account by opening a link. */
      changeEmail: createAuthEndpoint(
        "/email/change/confirm",
        { method: "POST", body: z.object({ token }), use: [sessionMiddleware] },
        async (c) => {
          const { internalAdapter, adapter } = c.context;
          const { id } = c.context.session.user;
          const row = await internalAdapter.consumeVerificationValue(
            `email-${changesOf(id)}:${await hashOf(c.body.token)}`,
          );
          const user = (await internalAdapter.findUserById(id)) as Person | null;
          if (!row || !user || new Date(row.expiresAt).getTime() <= Date.now())
            throw refuse(NOT_THEIRS);
          const { email: old, next } = JSON.parse(row.value) as Change;
          if (user.email !== old) throw refuse(NOT_THEIRS);
          await mustChange(c.context, id, next);
          const taken = async () => !!(await internalAdapter.findUserByEmail(next));
          if (await taken()) throw refuse(TAKEN);
          try {
            await internalAdapter.updateUser(id, { email: next, emailVerified: true });
          } catch (error) {
            throw (await taken()) ? refuse(TAKEN) : error;
          }
          // A parent manages their children's accounts by this address (ADR 0082).
          const parent = parentEmail(user);
          if (parent)
            await adapter.updateMany({
              model: "guardian",
              where: [{ field: "email", value: parent }],
              update: { email: next },
            });
          await dropChanges(c.context, id);
          await send(changedMail(old, user.username ?? "")).catch((error: unknown) =>
            console.error("Couldn't tell an old address about its change.", error),
          );
          return c.json({ ok: true });
        },
      ),
    },
  } satisfies BetterAuthPlugin;
}
