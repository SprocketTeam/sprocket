import type { AuthContext, BetterAuthPlugin } from "better-auth";
import {
  APIError,
  createAuthEndpoint,
  createAuthMiddleware,
  freshSessionMiddleware,
  sessionMiddleware,
} from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import * as z from "zod";
import { tidyUsername } from "../account/username.ts";
import { ADULT_AGE, answerFor, birthMonth, MIN_AGE, thisMonth, type AgeAnswer } from "./age.ts";
import { peopleIn } from "./bans.ts";
import type { Mail } from "./email.ts";
import { hashOf, newToken, TOKEN } from "./secrets.ts";
import { CLOSED as SIGN_UPS_CLOSED, FULL } from "./signUpRoom.ts";
import { nameProblem } from "./usernames.ts";

// Accounts for people under 13 (ADR 0079): a parent or guardian allows one by email, and nobody
// else ever sees anything of theirs. The parent manages it with the link in an email, or with a
// Sprocket account that has the same email (ADR 0082).

/** What a parent agreed to. Change it when `parents.tsx` or the email says something new. */
export const NOTICE_VERSION = "2026-12-24";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
export const REQUEST_DAYS = 7;
const MOST_ASKS = 3;
/** Of the day's emails (`MAIL_ROOM` in `email.ts`). */
const MOST_MAIL = 60;
/** Accounts that one parent makes in a day, counting the ones they delete. */
const MOST_ADDED = 5;
/** Accounts that one parent has. */
export const MOST_CHILDREN = 10;
const MOST_WRONG = 10;
const LOCK = 15 * 60 * 1000;

export const CHILD_ANSWER = "/child/answer";

/**
 * All that a child's session can use here. Everything else is refused, so something new stays
 * closed to them until it's added.
 */
const ALLOWED = new Set([
  "/get-session",
  "/sign-out",
  "/revoke-sessions",
  "/change-password",
  "/update-user",
  "/delete-user",
  "/desktop/approve",
  "/desktop/exchange",
  // Their link says whose account it is, not the session.
  "/email/verify",
  "/password/forgot",
  "/password/reset",
]);

export const isChild = (user: object | null | undefined) =>
  (user as { ageGroup?: string | null } | null | undefined)?.ageGroup === "child";

interface Account {
  email: string;
  emailVerified: boolean;
  ageGroup?: string | null;
}

/**
 * The email of the children this account manages, if it can manage any. An account whose age nobody
 * gave can't: it may be a student's, from an organization.
 */
export const parentEmail = (user: Account): string | null =>
  user.emailVerified && user.ageGroup === "adult" ? user.email.toLowerCase() : null;

/** The first month a child counts as 13, from the month they count as 18. */
export const teenFrom = (from: string) =>
  `${Number(from.slice(0, 4)) - (ADULT_AGE - MIN_AGE)}${from.slice(4)}`;

interface ChildRequest {
  id: string;
  username: string;
  password: string;
  email: string;
  adultFrom: string;
  tokenHash: string;
  expiresAt: Date;
  /** The account it's about, when an organization managed it until now (ADR 0109). */
  userId?: string | null;
}

interface Guardian {
  id: string;
  userId: string;
  email: string;
  tokenHash: string;
  noticeVersion: string;
  agreedAt: Date;
  wrongPasswords: number;
  lockedUntil: Date | null;
}

interface ChildUser {
  id: string;
  username: string;
  ageGroup: string | null;
  adultFrom: string | null;
  createdAt: Date;
}

export interface ChildOptions {
  site: string;
  /** Whether new ones can be made. The ones there are keep working. */
  open: () => boolean;
  /** The age screen's answer. */
  age: (headers: Headers | undefined) => Promise<AgeAnswer | undefined>;
  send: (mail: Mail) => Promise<void>;
  /** Deletes what the studio keeps, as the child: `token` is a session of theirs. */
  forget: (token: string) => Promise<void>;
  /** Accounts that an organization made, whose time there ended (ADR 0109). */
  leaving: {
    /** Null when a parent can't be asked about this one now. */
    find: (
      userId: string,
    ) => Promise<{ username: string; adultFrom: string; organization: string } | null>;
    /** Why an address can't be the parent's. */
    problem: (userId: string, email: string) => Promise<string | null>;
    /** Makes it a child's account, with this parent. False when it can't be one anymore. */
    keep: (
      userId: string,
      consent: {
        password: string;
        adultFrom: string;
        guardian: { email: string; tokenHash: string; noticeVersion: string };
      },
    ) => Promise<boolean>;
  };
}

const token = z.string().regex(TOKEN);
const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(320)
  .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Enter an email address.");
const password = z.string().max(128);

const refuse = (
  message: string,
  status: "BAD_REQUEST" | "FORBIDDEN" | "NOT_FOUND" = "BAD_REQUEST",
) => new APIError(status, { message });

function passwordProblem(value: string, username: string): string | undefined {
  if (value.length < 8) return "Use at least 8 characters for the password.";
  if (value.toLowerCase().includes(username.toLowerCase()))
    return "The password can't have the username in it.";
}

const WRONG = "Incorrect username or password.";
const GONE = "This link doesn't work anymore.";
const CLOSED = "Accounts for people under 13 aren't open yet.";
const TAKEN = "That username is taken. Try another one.";

type Context = Pick<AuthContext, "adapter" | "internalAdapter" | "password">;

interface Managed {
  child: ChildUser;
  guardian: Guardian;
}

async function managed(
  { adapter }: Context,
  where: { field: string; value: string }[],
  gone: string,
): Promise<Managed> {
  const guardian = await adapter.findOne<Guardian>({ model: "guardian", where });
  const child =
    guardian &&
    (await adapter.findOne<ChildUser>({
      model: "user",
      where: [{ field: "id", value: guardian.userId }],
    }));
  if (!guardian || !child || !isChild(child)) throw refuse(gone, "NOT_FOUND");
  return { guardian, child };
}

const byLink = async (context: Context, secret: string) =>
  managed(context, [{ field: "tokenHash", value: await hashOf(secret) }], GONE);

/** The same answer for an account that isn't theirs and one that doesn't exist. */
async function byParent(context: Context, user: object, id: string) {
  const email = parentEmail(user as Account);
  if (!email) throw refuse(NOT_YOURS, "NOT_FOUND");
  return managed(
    context,
    [
      { field: "userId", value: id },
      { field: "email", value: email },
    ],
    NOT_YOURS,
  );
}
const NOT_YOURS = "That account isn't here.";

const signOut = ({ internalAdapter }: Context, { child }: Managed) =>
  internalAdapter.deleteUserSessions(child.id);

async function changePassword(context: Context, account: Managed, password: string) {
  const { child, guardian } = account;
  const problem = passwordProblem(password, child.username);
  if (problem) throw refuse(problem);
  await context.internalAdapter.updatePassword(child.id, await context.password.hash(password));
  await signOut(context, account);
  await context.adapter.update({
    model: "guardian",
    where: [{ field: "id", value: guardian.id }],
    update: { wrongPasswords: 0, lockedUntil: null },
  });
}

async function usernameTaken({ adapter }: Context, username: string) {
  const where = [{ field: "username", value: username, mode: "insensitive" as const }];
  return !!(
    (await adapter.findOne({ model: "user", where })) ??
    (await adapter.findOne({ model: "childRequest", where }))
  );
}

interface SessionRow {
  id: string;
  userId: string;
  userAgent?: string | null;
  createdAt: Date;
  updatedAt: Date;
  expiresAt: Date;
}

/** Newest first, and without the tokens, which would sign someone in as the child. */
async function sessionsOf({ adapter }: Context, ids: string[]) {
  if (!ids.length) return [];
  const rows = await adapter.findMany<SessionRow>({
    model: "session",
    where: [
      { field: "userId", operator: "in", value: ids },
      { field: "expiresAt", operator: "gt", value: new Date() },
    ],
    limit: 1000,
  });
  return rows
    .map((row) => ({
      id: row.id,
      userId: row.userId,
      userAgent: row.userAgent ?? null,
      createdAt: new Date(row.createdAt).toISOString(),
      lastUsed: new Date(row.updatedAt).toISOString(),
    }))
    .toSorted((a, b) => b.lastUsed.localeCompare(a.lastUsed));
}

const summary = ({ child, guardian }: Managed) => ({
  id: child.id,
  username: child.username,
  /** The first month they count as 13, like "2031-05". */
  teenFrom: child.adultFrom ? teenFrom(child.adultFrom) : null,
  agreedAt: new Date(guardian.agreedAt).toISOString(),
});

export function childAccounts(options: ChildOptions) {
  // In the part after `#`, which browsers never send, so it isn't in any server's logs.
  const linkTo = (secret: string) => `${options.site}/parents#${secret}`;

  const askParent = (request: { username: string; email: string }, secret: string): Mail => ({
    kind: "child",
    to: request.email,
    subject: "Your child wants a Sprocket account",
    text: `Someone who said they're under 13 asked for a Sprocket account and gave this address as their parent's or guardian's. Sprocket is a studio for learning to code by making games and apps.

They can't have the account unless you allow it. The username they picked is "${request.username}".

What Sprocket would keep: the username, a password (scrambled, so we can't read it), the month they turn 18, your email address, their lesson progress, and the projects and settings they save to Sprocket Cloud. We use it only to run their account. We don't show it to anyone else, sell it, or use it for ads. They can't share projects, have a public profile, or join multiplayer rooms with this account.

What you can see: their projects in Sprocket Cloud, their lessons, and where the account is signed in. For that, use a Sprocket account of yours with this same email.

Read more, then allow it or say no:
${linkTo(secret)}

Privacy policy: ${options.site}/privacy

If you don't answer in ${REQUEST_DAYS} days, we delete this request and your email address. If you don't know who asked, choose Don't Allow or ignore this email.`,
  });

  const askToKeep = (username: string, organization: string, to: string, secret: string): Mail => ({
    kind: "child",
    to,
    subject: "Your child wants to keep their Sprocket account",
    text: `The Sprocket account "${username}" was made by ${organization}, and its time there ended. The person who uses it is under 13, and gave this address as their parent's or guardian's. Sprocket is a studio for learning to code by making games and apps.

They can only keep the account if you allow it. It then becomes a child's account that you manage, with the projects and lesson progress it has. ${organization} can't see or change it anymore.

What Sprocket would keep: the username, a password (scrambled, so we can't read it), the month they turn 18, your email address, their lesson progress, and the projects and settings they save to Sprocket Cloud. We use it only to run their account. We don't show it to anyone else, sell it, or use it for ads. They can't share projects, have a public profile, or join multiplayer rooms with this account.

What you can see: their projects in Sprocket Cloud, their lessons, and where the account is signed in. For that, use a Sprocket account of yours with this same email.

Read more, then allow it or say no:
${linkTo(secret)}

Privacy policy: ${options.site}/privacy

This email has to go to a parent or guardian. If you're the child, don't use the link: an account that was allowed with a child's own email is suspended.

If you don't answer in ${REQUEST_DAYS} days, we delete this request and your email address. If you don't know who asked, choose Don't Allow or ignore this email.`,
  });

  const confirmParent = (username: string, to: string, secret: string): Mail => ({
    kind: "child",
    to,
    subject: `You allowed the Sprocket account "${username}"`,
    text: `You allowed a Sprocket account for your child. Its username is "${username}".

If this wasn't you, or you change your mind, delete the account here. You can also set a new password, or sign it out everywhere:
${linkTo(secret)}

To see your child's projects, lessons, and sign-ins, use a Sprocket account of yours with this same email: ${options.site}/dashboard/children

Keep this email. Anyone with the link can manage the account. If you lose it, get a new one at ${options.site}/parents.`,
  });

  const newLinks = (to: string, links: { username: string; secret: string }[]): Mail => ({
    kind: "child",
    to,
    subject: "Your links to manage Sprocket accounts",
    text: `Here are new links to manage your child's Sprocket account. The old ones don't work anymore.

${links.map(({ username, secret }) => `${username}: ${linkTo(secret)}`).join("\n")}

If you didn't ask for this, you can ignore it. Only this address gets the links.`,
  });

  // Not a method below, because a parent who adds an account answers for it at once.
  const answerChildRequest = createAuthEndpoint(
    CHILD_ANSWER,
    { method: "POST", body: z.object({ token, allow: z.boolean() }) },
    async (c) => {
      const { adapter, internalAdapter } = c.context;
      const request = await adapter.findOne<ChildRequest>({
        model: "childRequest",
        where: [{ field: "tokenHash", value: await hashOf(c.body.token) }],
      });
      if (!request || new Date(request.expiresAt).getTime() <= Date.now())
        throw refuse(GONE, "NOT_FOUND");
      const done = () =>
        adapter.delete({ model: "childRequest", where: [{ field: "id", value: request.id }] });
      if (!c.body.allow) {
        await done();
        // Only a hash, so that nobody can keep asking them.
        await internalAdapter.createVerificationValue({
          identifier: `child-mail:${await hashOf(request.email)}:refused`,
          value: "refused",
          expiresAt: new Date(Date.now() + 30 * DAY),
        });
        return c.json({ ok: true });
      }
      if (!options.open()) throw refuse(CLOSED, "FORBIDDEN");
      const taken = await adapter.findOne<{ id: string }>({
        model: "user",
        where: [{ field: "username", value: request.username }],
      });
      if (taken && taken.id !== request.userId) {
        await done();
        throw refuse("Someone took that username. Your child can ask again with another one.");
      }
      const children = await adapter.count({
        model: "guardian",
        where: [{ field: "email", value: request.email }],
      });
      if (children >= MOST_CHILDREN)
        throw refuse(`One parent can have ${MOST_CHILDREN} children's accounts.`, "FORBIDDEN");
      if (request.userId) {
        const ended = "This account can't be kept anymore. Your child can see why in Account.";
        if (!(await options.leaving.find(request.userId))) {
          await done();
          throw refuse(ended, "NOT_FOUND");
        }
        const secret = newToken();
        // Before the change, because the rule asks for this email and the change can't be undone.
        await options
          .send(confirmParent(request.username, request.email, secret))
          .catch((error: unknown) => {
            console.error("Couldn't email a parent.", error);
            throw refuse("Couldn't send the email. Try again.");
          });
        const kept = await options.leaving.keep(request.userId, {
          password: request.password,
          adultFrom: request.adultFrom,
          guardian: {
            email: request.email,
            tokenHash: await hashOf(secret),
            noticeVersion: `${NOTICE_VERSION} organization`,
          },
        });
        await done();
        if (!kept) throw refuse(ended, "NOT_FOUND");
        return c.json({ ok: true });
      }
      const user = await internalAdapter
        .createUser(
          {
            name: "",
            // Nobody gets mail here: `.invalid` never exists. It's only that every account has one.
            email: `${crypto.randomUUID()}@child.invalid`,
            emailVerified: false,
            username: request.username,
            ageGroup: "child",
            adultFrom: request.adultFrom,
          },
          { method: "email-password" },
        )
        .catch((error: unknown) => {
          if (error instanceof APIError && error.body?.code === FULL)
            throw refuse("Sprocket is full right now. Try again later.", "FORBIDDEN");
          if (error instanceof APIError && error.body?.code === SIGN_UPS_CLOSED)
            throw refuse("New accounts are paused right now. Try again later.", "FORBIDDEN");
          if (error instanceof APIError) throw error;
          console.error("Couldn't make a child's account.", error);
          throw refuse("Couldn't make the account. Try again.");
        });
      const secret = newToken();
      try {
        await internalAdapter.linkAccount({
          userId: user.id,
          providerId: "credential",
          accountId: user.id,
          password: request.password,
        });
        await adapter.create({
          model: "guardian",
          data: {
            userId: user.id,
            email: request.email,
            tokenHash: await hashOf(secret),
            noticeVersion: NOTICE_VERSION,
            agreedAt: new Date(),
            wrongPasswords: 0,
            lockedUntil: null,
          },
        });
        // The rule for consent by email asks for this second one (16 CFR 312.5(b)(2)(viii)).
        await options.send(confirmParent(request.username, request.email, secret));
      } catch (error) {
        console.error("Couldn't finish a child's account.", error);
        await internalAdapter.deleteUser(user.id);
        throw refuse("Couldn't make the account. Try again.");
      }
      await done();
      return c.json({ ok: true });
    },
  );

  /** Saves a request for a parent's answer, and emails them. */
  async function sendRequest(
    context: Context,
    asked: {
      username: string;
      password: string;
      email: string;
      adultFrom: string;
      keeps?: { userId: string; organization: string };
    },
  ) {
    const { adapter, internalAdapter } = context;
    const { username, email, keeps } = asked;
    const now = Date.now();
    await adapter.deleteMany({
      model: "childRequest",
      where: [{ field: "expiresAt", operator: "lt", value: new Date(now) }],
    });

    const to = await hashOf(email);
    const mailed = (
      await adapter.findMany<{ identifier: string; expiresAt: Date }>({
        model: "verification",
        where: [{ field: "identifier", operator: "starts_with", value: "child-mail:" }],
        limit: 1000,
      })
    ).filter((row) => new Date(row.expiresAt).getTime() > now);
    if (mailed.some((row) => row.identifier === `child-mail:${to}:refused`))
      throw refuse("That parent or guardian said no.", "FORBIDDEN");
    const asks = mailed.filter((row) => row.identifier === `child-mail:${to}`);
    if (asks.length >= MOST_ASKS || mailed.length >= MOST_MAIL)
      throw refuse("Too many requests. Try again tomorrow.", "FORBIDDEN");

    // A teen can't stand in for a parent.
    const parent = (await internalAdapter.findUserByEmail(email))?.user as
      | { ageGroup?: string | null }
      | undefined;
    if (parent?.ageGroup === "teen") throw refuse("Use a parent's or guardian's email.");
    // Asking again, with another address or because the email got lost, replaces the request before.
    if (keeps)
      await adapter.deleteMany({
        model: "childRequest",
        where: [{ field: "userId", value: keeps.userId }],
      });
    else if (await usernameTaken(context, username)) throw refuse(TAKEN);

    const secret = newToken();
    const request = await adapter.create<Record<string, unknown>, ChildRequest>({
      model: "childRequest",
      data: {
        username,
        password: await context.password.hash(asked.password),
        email,
        adultFrom: asked.adultFrom,
        tokenHash: await hashOf(secret),
        expiresAt: new Date(now + REQUEST_DAYS * DAY),
        userId: keeps?.userId ?? null,
      },
    });
    try {
      await options.send(
        keeps
          ? askToKeep(username, keeps.organization, email, secret)
          : askParent({ username, email }, secret),
      );
    } catch (error) {
      console.error("Couldn't email a parent.", error);
      await adapter.delete({ model: "childRequest", where: [{ field: "id", value: request.id }] });
      throw refuse("Couldn't send the email. Try again.");
    }
    await internalAdapter.createVerificationValue({
      identifier: `child-mail:${to}`,
      value: "sent",
      expiresAt: new Date(now + DAY),
    });
  }

  async function remove(context: Context, account: Managed) {
    const { internalAdapter } = context;
    const session = await internalAdapter.createSession(account.child.id);
    await options.forget(session.token);
    await signOut(context, account);
    await internalAdapter.deleteUser(account.child.id);
  }

  return {
    id: "child-accounts",
    schema: {
      childRequest: {
        fields: {
          username: { type: "string", required: true, unique: true },
          password: { type: "string", required: true, returned: false },
          email: { type: "string", required: true },
          adultFrom: { type: "string", required: true },
          tokenHash: { type: "string", required: true, unique: true },
          expiresAt: { type: "date", required: true },
          userId: { type: "string", required: false },
        },
      },
      guardian: {
        fields: {
          userId: {
            type: "string",
            required: true,
            unique: true,
            references: { model: "user", field: "id", onDelete: "cascade" },
          },
          email: { type: "string", required: true },
          tokenHash: { type: "string", required: true, unique: true },
          noticeVersion: { type: "string", required: true },
          agreedAt: { type: "date", required: true },
          wrongPasswords: { type: "number", required: true, defaultValue: 0 },
          lockedUntil: { type: "date", required: false },
        },
      },
    },
    hooks: {
      before: [
        {
          matcher: (c) => !!c.path && !ALLOWED.has(c.path) && !c.path.startsWith("/child/"),
          handler: createAuthMiddleware(async (c) => {
            if ((await peopleIn(c)).some(isChild))
              throw refuse("This account can't do that.", "FORBIDDEN");
          }),
        },
      ],
    },
    endpoints: {
      askForChildAccount: createAuthEndpoint(
        "/child/request",
        { method: "POST", body: z.object({ username: z.string(), password, email }) },
        async (c) => {
          if (!options.open()) throw refuse(CLOSED, "FORBIDDEN");
          const age = await options.age(c.headers ?? c.request?.headers);
          if (age?.verdict !== "under" || !age.adultFrom)
            throw refuse("Enter when you were born first.", "FORBIDDEN");
          const username = tidyUsername(c.body.username);
          const problem = nameProblem(username) ?? passwordProblem(c.body.password, username);
          if (problem) throw refuse(problem);
          const { email, password } = c.body;
          await sendRequest(c.context, { username, password, email, adultFrom: age.adultFrom });
          return c.json({ ok: true });
        },
      ),

      /** The same for an account that an organization made, when its time there ended (ADR 0109). */
      askToKeepAccount: createAuthEndpoint(
        "/child/keep-account",
        {
          method: "POST",
          body: z.object({ password, email, isParents: z.boolean() }),
          use: [freshSessionMiddleware],
        },
        async (c) => {
          if (!options.open()) throw refuse(CLOSED, "FORBIDDEN");
          const { id } = c.context.session.user;
          const found = await options.leaving.find(id);
          if (!found) throw refuse("You can't ask for this now. Refresh the page.", "FORBIDDEN");
          if (!c.body.isParents)
            throw refuse("Confirm that this is a parent's or guardian's email.");
          const { username, adultFrom, organization } = found;
          const problem =
            passwordProblem(c.body.password, username) ??
            (await options.leaving.problem(id, c.body.email));
          if (problem) throw refuse(problem);
          await sendRequest(c.context, {
            username,
            password: c.body.password,
            email: c.body.email,
            adultFrom,
            keeps: { userId: id, organization },
          });
          return c.json({ ok: true });
        },
      ),

      /** What a parent's link is for: a request to answer, or an account to manage. */
      openParentLink: createAuthEndpoint(
        "/child/parent",
        { method: "POST", body: z.object({ token }) },
        async (c) => {
          const tokenHash = await hashOf(c.body.token);
          const { adapter } = c.context;
          const where = [{ field: "tokenHash", value: tokenHash }];
          const request = await adapter.findOne<ChildRequest>({ model: "childRequest", where });
          if (request && new Date(request.expiresAt).getTime() > Date.now())
            return c.json({
              kind: "request" as const,
              username: request.username,
              organization: request.userId
                ? ((await options.leaving.find(request.userId))?.organization ?? null)
                : null,
            });
          const { child, guardian } = await managed(c.context, where, GONE);
          return c.json({
            kind: "account" as const,
            id: child.id,
            username: child.username,
            agreedAt: new Date(guardian.agreedAt).toISOString(),
          });
        },
      ),

      answerChildRequest,

      signInChild: createAuthEndpoint(
        "/child/sign-in",
        { method: "POST", body: z.object({ username: z.string(), password }) },
        async (c) => {
          const { adapter, internalAdapter } = c.context;
          const user = await adapter.findOne<ChildUser>({
            model: "user",
            where: [{ field: "username", value: tidyUsername(c.body.username) }],
          });
          const child = isChild(user) ? user : null;
          const guardian =
            child &&
            (await adapter.findOne<Guardian>({
              model: "guardian",
              where: [{ field: "userId", value: child.id }],
            }));
          const accounts = child ? await internalAdapter.findAccounts(child.id) : [];
          const hash = accounts.find((a) => a.providerId === "credential")?.password;
          if (!child || !guardian || !hash) {
            // As slow as a wrong password, so the time doesn't say which usernames are children's.
            await c.context.password.hash(c.body.password);
            throw refuse(WRONG);
          }
          const now = Date.now();
          if (guardian.lockedUntil && new Date(guardian.lockedUntil).getTime() > now) {
            await c.context.password.hash(c.body.password);
            throw refuse(WRONG);
          }
          const where = [{ field: "id", value: guardian.id }];
          if (!(await c.context.password.verify({ hash, password: c.body.password }))) {
            const wrong = guardian.wrongPasswords + 1;
            await adapter.update({
              model: "guardian",
              where,
              update:
                wrong >= MOST_WRONG
                  ? { wrongPasswords: 0, lockedUntil: new Date(now + LOCK) }
                  : { wrongPasswords: wrong },
            });
            throw refuse(WRONG);
          }
          if (guardian.wrongPasswords || guardian.lockedUntil)
            await adapter.update({
              model: "guardian",
              where,
              update: { wrongPasswords: 0, lockedUntil: null },
            });
          const found = await internalAdapter.findUserById(child.id);
          const session = await internalAdapter.createSession(child.id);
          await setSessionCookie(c, { session, user: found! });
          return c.json({ ok: true });
        },
      ),

      /** The same answer whether or not the address has any. */
      sendParentLinks: createAuthEndpoint(
        "/child/parent-links",
        { method: "POST", body: z.object({ email }) },
        async (c) => {
          const { adapter, internalAdapter } = c.context;
          const key = `child-links:${await hashOf(c.body.email)}`;
          const recent = await internalAdapter.findVerificationValue(key);
          if (recent && new Date(recent.expiresAt).getTime() > Date.now())
            return c.json({ ok: true });
          const mine = await adapter.findMany<Guardian>({
            model: "guardian",
            where: [{ field: "email", value: c.body.email }],
          });
          if (!mine.length) return c.json({ ok: true });
          await internalAdapter.createVerificationValue({
            identifier: key,
            value: "sent",
            expiresAt: new Date(Date.now() + HOUR),
          });
          const links = await Promise.all(
            mine.map(async (guardian) => {
              const child = await adapter.findOne<ChildUser>({
                model: "user",
                where: [{ field: "id", value: guardian.userId }],
              });
              return { id: guardian.id, username: child?.username ?? "", secret: newToken() };
            }),
          );
          for (const { id, secret } of links)
            await adapter.update({
              model: "guardian",
              where: [{ field: "id", value: id }],
              update: { tokenHash: await hashOf(secret) },
            });
          await options.send(newLinks(c.body.email, links)).catch((error: unknown) => {
            console.error("Couldn't email a parent's links.", error);
          });
          return c.json({ ok: true });
        },
      ),

      /** Lets a parent in to see everything too: signed in, the Account page downloads it all. */
      setChildPassword: createAuthEndpoint(
        "/child/parent-password",
        { method: "POST", body: z.object({ token, password }) },
        async (c) => {
          await changePassword(c.context, await byLink(c.context, c.body.token), c.body.password);
          return c.json({ ok: true });
        },
      ),

      signOutChild: createAuthEndpoint(
        "/child/parent-sign-out",
        { method: "POST", body: z.object({ token }) },
        async (c) => {
          await signOut(c.context, await byLink(c.context, c.body.token));
          return c.json({ ok: true });
        },
      ),

      deleteChildAccount: createAuthEndpoint(
        "/child/parent-delete",
        { method: "POST", body: z.object({ token }) },
        async (c) => {
          await remove(c.context, await byLink(c.context, c.body.token));
          return c.json({ ok: true });
        },
      ),

      // The same from a parent's Sprocket account (ADR 0082). A child's session is refused before
      // these run, because `/children/` isn't in `ALLOWED`.

      listChildren: createAuthEndpoint(
        "/children/list",
        { method: "GET", use: [sessionMiddleware] },
        async (c) => {
          const user = c.context.session.user as Account;
          const email = parentEmail(user);
          if (!email)
            return c.json({
              state: user.ageGroup === "adult" ? ("verify" as const) : ("refused" as const),
              open: false,
              children: [],
            });
          const { adapter } = c.context;
          const guardians = await adapter.findMany<Guardian>({
            model: "guardian",
            where: [{ field: "email", value: email }],
          });
          const ids = guardians.map((guardian) => guardian.userId);
          const users = ids.length
            ? await adapter.findMany<ChildUser>({
                model: "user",
                where: [{ field: "id", operator: "in", value: ids }],
              })
            : [];
          const sessions = await sessionsOf(c.context, ids);
          return c.json({
            state: "ok" as const,
            open: options.open(),
            children: guardians
              .flatMap((guardian) => {
                const child = users.find(({ id }) => id === guardian.userId);
                if (!child || !isChild(child)) return [];
                const lastUsed = sessions.find(({ userId }) => userId === child.id)?.lastUsed;
                return { ...summary({ child, guardian }), lastUsed: lastUsed ?? null };
              })
              .toSorted((a, b) => a.username.localeCompare(b.username)),
          });
        },
      ),

      getChild: createAuthEndpoint(
        "/children/get",
        { method: "GET", query: z.object({ id: z.string() }), use: [sessionMiddleware] },
        async (c) => {
          const account = await byParent(c.context, c.context.session.user, c.query.id);
          const sessions = await sessionsOf(c.context, [account.child.id]);
          return c.json({
            ...summary(account),
            sessions: sessions.map(({ id, userAgent, createdAt, lastUsed }) => ({
              id,
              userAgent,
              createdAt,
              lastUsed,
            })),
          });
        },
      ),

      addChild: createAuthEndpoint(
        "/children/add",
        {
          method: "POST",
          body: z.object({
            username: z.string(),
            password,
            year: z.number(),
            month: z.number(),
            isParent: z.boolean(),
          }),
          use: [sessionMiddleware],
        },
        async (c) => {
          const parent = parentEmail(c.context.session.user as unknown as Account);
          if (!parent) throw refuse("Verify your email first.", "FORBIDDEN");
          if (!options.open()) throw refuse(CLOSED, "FORBIDDEN");
          if (!c.body.isParent) throw refuse("Confirm that you're their parent or guardian.");
          const today = new Date();
          const born = birthMonth(c.body, today);
          if (!born) throw refuse("Enter the month and year they were born.");
          const age = answerFor(born.year, born.month, today);
          if (age.verdict !== "under" || !age.adultFrom)
            throw refuse("People who are 13 or older make an account of their own.");
          const username = tidyUsername(c.body.username);
          const problem = nameProblem(username) ?? passwordProblem(c.body.password, username);
          if (problem) throw refuse(problem);
          if (await usernameTaken(c.context, username)) throw refuse(TAKEN);

          const { adapter, internalAdapter } = c.context;
          const identifier = `child-add:${await hashOf(parent)}`;
          const added = await adapter.findMany<{ expiresAt: Date }>({
            model: "verification",
            where: [{ field: "identifier", value: identifier }],
          });
          const now = Date.now();
          if (added.filter((row) => new Date(row.expiresAt).getTime() > now).length >= MOST_ADDED)
            throw refuse("Too many new accounts. Try again tomorrow.", "FORBIDDEN");
          const secret = newToken();
          const request = await adapter.create<Record<string, unknown>, ChildRequest>({
            model: "childRequest",
            data: {
              username,
              password: await c.context.password.hash(c.body.password),
              email: parent,
              adultFrom: age.adultFrom,
              tokenHash: await hashOf(secret),
              expiresAt: new Date(now + HOUR),
            },
          });
          try {
            await answerChildRequest({
              context: c.context,
              headers: c.headers,
              request: c.request,
              body: { token: secret, allow: true },
            });
          } finally {
            await adapter.delete({
              model: "childRequest",
              where: [{ field: "id", value: request.id }],
            });
          }
          await internalAdapter.createVerificationValue({
            identifier,
            value: "added",
            expiresAt: new Date(now + DAY),
          });
          const child = await adapter.findOne<ChildUser>({
            model: "user",
            where: [{ field: "username", value: username }],
          });
          return c.json({ id: child!.id });
        },
      ),

      setChildPasswordAsParent: createAuthEndpoint(
        "/children/password",
        {
          method: "POST",
          body: z.object({ id: z.string(), password }),
          use: [freshSessionMiddleware],
        },
        async (c) => {
          const account = await byParent(c.context, c.context.session.user, c.body.id);
          await changePassword(c.context, account, c.body.password);
          return c.json({ ok: true });
        },
      ),

      signOutChildAsParent: createAuthEndpoint(
        "/children/sign-out",
        { method: "POST", body: z.object({ id: z.string() }), use: [sessionMiddleware] },
        async (c) => {
          await signOut(c.context, await byParent(c.context, c.context.session.user, c.body.id));
          return c.json({ ok: true });
        },
      ),

      deleteChildAsParent: createAuthEndpoint(
        "/children/delete",
        { method: "POST", body: z.object({ id: z.string() }), use: [freshSessionMiddleware] },
        async (c) => {
          await remove(c.context, await byParent(c.context, c.context.session.user, c.body.id));
          return c.json({ ok: true });
        },
      ),

      /** At 13 it becomes a teen's account, with an email of their own, and forgets the parent's. */
      switchToTeenAccount: createAuthEndpoint(
        "/child/teen-account",
        { method: "POST", body: z.object({ email, password }), use: [sessionMiddleware] },
        async (c) => {
          const { adapter, internalAdapter } = c.context;
          const child = await adapter.findOne<ChildUser>({
            model: "user",
            where: [{ field: "id", value: c.context.session.user.id }],
          });
          if (!child || !isChild(child)) throw refuse("Your account doesn't need to switch.");
          if (!child.adultFrom || teenFrom(child.adultFrom) > thisMonth(new Date()))
            throw refuse("You can switch when you're 13.", "FORBIDDEN");
          const accounts = await internalAdapter.findAccounts(child.id);
          const hash = accounts.find((a) => a.providerId === "credential")?.password;
          if (!hash || !(await c.context.password.verify({ hash, password: c.body.password })))
            throw refuse("That password isn't right.");
          if (await internalAdapter.findUserByEmail(c.body.email))
            throw refuse("That email already has an account.");
          await internalAdapter.updateUser(child.id, {
            ageGroup: "teen",
            email: c.body.email,
            emailVerified: false,
          });
          await adapter.delete({
            model: "guardian",
            where: [{ field: "userId", value: child.id }],
          });
          return c.json({ ok: true });
        },
      ),
    },
  } satisfies BetterAuthPlugin;
}
