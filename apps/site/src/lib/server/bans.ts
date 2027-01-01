import type { AuthContext, BetterAuthPlugin, GenericEndpointContext } from "better-auth";
import {
  APIError,
  createAuthEndpoint,
  createAuthMiddleware,
  getSessionFromCtx,
  sessionMiddleware,
} from "better-auth/api";
import { bearer } from "better-auth/plugins";
import { DOMAIN } from "@sprocket/course";
import * as z from "zod";
import { identitiesOf, identityHash, tidyEmail } from "./bansIdentity.ts";
import type { Mail } from "./email.ts";

// Bans (ADR 0081): a week without sharing, then a ban. The rows here are the truth, and the studio
// has a copy of who can't share.

/** Someone reads this one, unlike the address that emails come from. */
export const APPEALS = `support@${DOMAIN}`;
export const BANNED = "BANNED";
/** An email, or a Google or GitHub account, of someone who has a ban or a week without sharing. */
export const IDENTITY_BANNED = "IDENTITY_BANNED";
/** For a child's account that was allowed with the child's own email (ADR 0109). The person sees it. */
export const PARENT_EMAIL_REASON =
  "We suspended this account. It's for someone under 13, and a parent or guardian has to allow it. The email that allowed it was the child's own, not a parent's or guardian's. If a parent or guardian wants the account to go on, they can write to us.";
export const WEEK = 7 * 24 * 60 * 60 * 1000;
export const MOST_REASON = 1000;

export type BanKind = "sharing" | "account";

export interface ActiveBan {
  /** `sharing` is a week without sharing, and `account` is a ban. */
  kind: BanKind;
  reason: string;
  /** Null when it doesn't end by itself. */
  until: Date | null;
  since: Date;
}

type Studio = { until: Date | null } | null;

type StaffUser = { id: string; email: string; emailVerified: boolean };

export interface BanOptions {
  /** Makes hashes of emails that nobody can guess their way back from. */
  secret: string;
  /** Nobody bans these. */
  isStaff: (user: StaffUser) => boolean | Promise<boolean>;
  /** Whether someone may ban people, or look at who is banned. */
  mayStaff: (user: StaffUser, what: "ban" | "review") => boolean | Promise<boolean>;
  send: (mail: Mail) => Promise<void>;
  /** Hides or shows what someone shared. False when the studio didn't do it. */
  tellStudio: (userId: string, ban: Studio) => Promise<boolean>;
  /** Ends what other people see of a banned account. */
  endLinks: (userId: string) => Promise<void>;
}

/** What Better Auth's adapter does, as far as reading a ban needs it. */
export interface BanAdapter {
  findMany: <T>(query: {
    model: string;
    where?: { field: string; value: string }[];
  }) => Promise<T[]>;
}

type Adapter = AuthContext["adapter"];

interface BanRow {
  id: string;
  userId: string;
  username: string;
  kind: BanKind;
  reason: string;
  createdAt: Date;
  until: Date | null;
  liftedAt: Date | null;
}

interface Person {
  id: string;
  email: string;
  emailVerified: boolean;
  username?: string | null;
  twoFactorEnabled?: boolean | null;
}

/**
 * All that a banned account's session can use here. Everything else is refused, so something new
 * stays closed. Signing in is here because deleting an account needs a recent sign-in.
 */
const ALLOWED = new Set([
  "/get-session",
  "/sign-out",
  "/delete-user",
  "/sign-in/email",
  "/sign-in/username",
  "/sign-in/social",
  "/callback/:id",
  "/sign-in/sso",
  "/sso/callback",
  "/sso/callback/:providerId",
  "/sso/saml2/sp/acs/:providerId",
  "/child/sign-in",
  "/passkey/generate-authenticate-options",
  "/passkey/verify-authentication",
  "/two-factor/verify-totp",
  "/two-factor/verify-backup-code",
  // Their link says whose account it is, not the session.
  "/password/forgot",
  "/password/reset",
]);

const refuse = (
  message: string,
  status: "BAD_REQUEST" | "FORBIDDEN" | "NOT_FOUND" | "CONFLICT" | "BAD_GATEWAY" = "BAD_REQUEST",
  code?: string,
) => new APIError(status, { message, ...(code && { code }) });

const isActive = ({ liftedAt, until }: BanRow) =>
  !liftedAt && (!until || new Date(until).getTime() > Date.now());

/** A ban counts before a week without sharing. */
const strongest = (rows: BanRow[]): BanRow | undefined =>
  rows
    .filter(isActive)
    .sort(
      (a, b) =>
        Number(b.kind === "account") - Number(a.kind === "account") ||
        (b.until ? new Date(b.until).getTime() : 0) - (a.until ? new Date(a.until).getTime() : 0),
    )[0];

const historyOf = (adapter: BanAdapter, userId: string) =>
  adapter.findMany<BanRow>({ model: "ban", where: [{ field: "userId", value: userId }] });

export async function activeBan(adapter: BanAdapter, userId: string): Promise<ActiveBan | null> {
  const ban = strongest(await historyOf(adapter, userId));
  if (!ban) return null;
  return {
    kind: ban.kind,
    reason: ban.reason,
    until: ban.until ? new Date(ban.until) : null,
    since: new Date(ban.createdAt),
  };
}

/** Finds rows by a long list, in parts, because D1 takes 100 values at a time. */
async function findIn<T>(adapter: Adapter, model: string, field: string, values: string[]) {
  const found: T[] = [];
  const all = [...new Set(values)];
  for (let i = 0; i < all.length; i += 50)
    found.push(
      ...(await adapter.findMany<T>({
        model,
        where: [{ field, operator: "in", value: all.slice(i, i + 50) }],
        limit: 10_000,
      })),
    );
  return found;
}

async function activeWith(adapter: Adapter, hashes: string[]): Promise<BanRow[]> {
  const matches = await findIn<{ banId: string }>(adapter, "bannedIdentity", "hash", hashes);
  if (!matches.length) return [];
  const rows = await findIn<BanRow>(
    adapter,
    "ban",
    "id",
    matches.map((match) => match.banId),
  );
  return rows.filter(isActive);
}

/** Whether nobody may use this email for an account now. */
export const emailBanned = async (adapter: Adapter, secret: string, email: string) =>
  (await activeWith(adapter, [await identityHash(secret, "email", email)])).length > 0;

const asBearer = bearer().hooks.before[0]!;

/**
 * Everyone this request is signed in as. A hook doesn't see the session that the bearer plugin's
 * hook found, so this asks that one itself, and looks at the cookie too.
 */
export async function peopleIn(c: GenericEndpointContext): Promise<Person[]> {
  const people = new Map<string, Person>();
  const add = (session: { user: object } | null | undefined) => {
    const user = session?.user as Person | undefined;
    if (user) people.set(user.id, user);
  };
  add(c.context.session);
  const headers = c.headers ?? c.request?.headers;
  if (!headers) return [...people.values()];
  const ways = [headers];
  if (headers.get("authorization")) {
    const found = (await asBearer.handler({ ...c, headers, returnHeaders: false } as never)) as {
      context?: { headers?: Headers };
    } | void;
    if (found?.context?.headers) ways.push(found.context.headers);
  }
  for (const way of ways)
    add(
      await getSessionFromCtx(
        {
          ...c,
          headers: way,
          request: undefined,
          query: {},
          responseHeaders: new Headers(),
          context: { ...c.context, session: null },
        } as never,
        { disableCookieCache: true, disableRefresh: true },
      ),
    );
  return [...people.values()];
}

const day = (date: Date) =>
  `${date.toLocaleString("en-US", { dateStyle: "long", timeStyle: "short", timeZone: "UTC" })} UTC`;

const banMail = (to: string, username: string, ban: BanRow): Mail => {
  const week = ban.kind === "sharing";
  return {
    kind: "notice",
    to,
    subject: week
      ? "You can't share projects on Sprocket for a week"
      : "Your Sprocket account is banned",
    text: `${
      week
        ? `The Sprocket account "${username}" can't share projects until ${day(new Date(ban.until!))}. Until then, nobody can open the projects it shared. After that, sharing works again by itself. Everything else in the account still works.`
        : `The Sprocket account "${username}" is banned. The ban has no end date. Nobody can see its profile or the projects it shared, and it can't be used in Sprocket. You can still sign in to download your data or delete the account.`
    }

Why: ${ban.reason}

If you break the rules again${week ? ", the account can be banned" : " with another account, that one can be banned too"}.

If you think this is a mistake, write to ${APPEALS} and say what happened. Don't reply to this email, because nobody reads the replies.`,
  };
};

const hasInbox = (email: string) => !email.endsWith(".invalid");

export function bans(options: BanOptions) {
  const same = (a: Studio, b: Studio) =>
    !a === !b && (a?.until?.getTime() ?? null) === (b?.until?.getTime() ?? null);

  const tell = (userId: string, state: Studio) =>
    options.tellStudio(userId, state).catch((error: unknown) => {
      console.error("Couldn't tell the studio about a ban.", error);
      return false;
    });

  /** Goes on until the studio has what's saved here, in case someone else changed it meanwhile. */
  async function settle(adapter: Adapter, userId: string, told: Studio) {
    for (let i = 0; i < 5; i++) {
      const ban = await activeBan(adapter, userId);
      const now = ban && { until: ban.until };
      if (same(now, told)) return;
      if (!(await tell(userId, now))) break;
      told = now;
    }
    console.error("The studio may have an old answer about who can't share.", userId);
  }

  /** Tells the studio about everyone, or about nobody. */
  async function tellAll(adapter: Adapter, userIds: string[], state: Studio) {
    for (const [i, userId] of userIds.entries()) {
      if (await tell(userId, state)) continue;
      for (const undo of userIds.slice(0, i + 1)) {
        const ban = await activeBan(adapter, undo);
        await tell(undo, ban && { until: ban.until });
      }
      throw refuse("Couldn't reach Sprocket Studio, so nothing changed. Try again.", "BAD_GATEWAY");
    }
  }

  async function refuseIdentity(adapter: Adapter, hash: string, userId?: string) {
    const found = await activeWith(adapter, [hash]);
    // Someone with a week without sharing can connect their own account again.
    if (found.some((ban) => ban.userId !== userId))
      throw refuse(
        `That ${hash.startsWith("email:") ? "email" : "account"} can't be used on Sprocket. If you think this is a mistake, write to ${APPEALS}.`,
        "FORBIDDEN",
        IDENTITY_BANNED,
      );
  }

  /** Other accounts that get the same person's email. */
  async function sameInbox(adapter: Adapter, person: Person): Promise<Person[]> {
    // Otherwise anyone could type someone else's address, and get that person's account banned.
    if (!person.emailVerified || !hasInbox(person.email)) return [];
    const inbox = tidyEmail(person.email);
    const domain = inbox.slice(inbox.lastIndexOf("@"));
    const found: Person[] = [];
    for (const end of domain === "@gmail.com" ? [domain, "@googlemail.com"] : [domain])
      for (let offset = 0; ; offset += 500) {
        const page = await adapter.findMany<Person>({
          model: "user",
          where: [{ field: "email", operator: "ends_with", value: end }],
          sortBy: { field: "id", direction: "asc" },
          limit: 500,
          offset,
        });
        found.push(...page.filter((u) => u.id !== person.id && tidyEmail(u.email) === inbox));
        if (page.length < 500) break;
      }
    const staff = await Promise.all(found.map(async (other) => options.isStaff(other)));
    return found.filter((_, i) => !staff[i]);
  }

  /** What apps got from someone, so none of them has a banned person. */
  async function forgetApps(adapter: Adapter, userId: string) {
    const where = [{ field: "userId", value: userId }];
    for (const model of ["oauthAccessToken", "oauthRefreshToken", "oauthConsent"])
      await adapter.deleteMany({ model, where });
  }

  /** Nobody can sign in to an app that a banned person made. */
  const setAppsOff = (adapter: Adapter, userId: string, disabled: boolean) =>
    adapter.updateMany({
      model: "oauthClient",
      where: [{ field: "userId", value: userId }],
      update: { disabled },
    });

  async function save(
    adapter: Adapter,
    person: Person,
    history: BanRow[],
    ban: Pick<BanRow, "kind" | "reason" | "createdAt" | "until">,
  ) {
    const numbers = history.map((row) => Number(row.id.split(".").at(-1)) || 0);
    // The next number, so when two people act at once, the second one's row can't be saved.
    const id = `${person.id}.${Math.max(0, ...numbers) + 1}`;
    const accounts = await adapter.findMany<{ providerId: string; accountId: string }>({
      model: "account",
      where: [{ field: "userId", value: person.id }],
      limit: 1000,
    });
    const hashes = await identitiesOf(options.secret, person.email, accounts);
    const row = await adapter.create<Record<string, unknown>, BanRow>({
      model: "ban",
      data: { id, userId: person.id, username: person.username ?? "", ...ban, liftedAt: null },
      forceAllowId: true,
    });
    try {
      for (const hash of hashes)
        await adapter.create({ model: "bannedIdentity", data: { banId: id, hash } });
      // One at a time: a ban ends the week that came before it.
      for (const old of history.filter(isActive))
        await adapter.update({
          model: "ban",
          where: [{ field: "id", value: old.id }],
          update: { until: ban.createdAt },
        });
      if (ban.kind === "account") {
        await forgetApps(adapter, person.id);
        await setAppsOff(adapter, person.id, true);
        await options.endLinks(person.id);
      }
    } catch (error) {
      await adapter.delete({ model: "ban", where: [{ field: "id", value: id }] });
      for (const old of history.filter(isActive))
        await adapter.update({
          model: "ban",
          where: [{ field: "id", value: old.id }],
          update: { until: old.until },
        });
      throw error;
    }
    return row;
  }

  const staffOnly = async (c: GenericEndpointContext, what: "ban" | "review") => {
    const user = c.context.session?.user as Person | undefined;
    if (
      !user ||
      !(await options.mayStaff(user, what)) ||
      (await activeBan(c.context.adapter, user.id))?.kind === "account"
    )
      throw refuse("Nothing here.", "NOT_FOUND");
  };

  return {
    id: "bans",
    schema: {
      ban: {
        fields: {
          userId: { type: "string", required: true },
          username: { type: "string", required: true },
          kind: { type: "string", required: true },
          reason: { type: "string", required: true },
          createdAt: { type: "date", required: true },
          until: { type: "date", required: false },
          liftedAt: { type: "date", required: false },
        },
      },
      bannedIdentity: {
        fields: {
          banId: {
            type: "string",
            required: true,
            references: { model: "ban", field: "id", onDelete: "cascade" },
          },
          hash: { type: "string", required: true },
        },
      },
    },
    init: ({ adapter }) => ({
      options: {
        databaseHooks: {
          user: {
            create: {
              before: async (user) => {
                await refuseIdentity(
                  adapter,
                  await identityHash(options.secret, "email", user.email),
                );
              },
            },
            update: {
              before: async (user) => {
                if (typeof user.email === "string")
                  await refuseIdentity(
                    adapter,
                    await identityHash(options.secret, "email", user.email),
                  );
              },
            },
          },
          account: {
            create: {
              before: async (account) => {
                if (account.providerId === "credential") return;
                const { userId } = account;
                const hash = await identityHash(
                  options.secret,
                  account.providerId,
                  account.accountId,
                );
                try {
                  await refuseIdentity(adapter, hash, userId);
                } catch (error) {
                  await dropHalfMade(adapter, userId);
                  throw error;
                }
                const mine = strongest(await historyOf(adapter, userId));
                if (mine?.kind === "account")
                  throw refuse("This account is banned.", "FORBIDDEN", BANNED);
                // So deleting the account and starting again with this one doesn't end the week.
                if (mine)
                  await adapter.create({ model: "bannedIdentity", data: { banId: mine.id, hash } });
              },
            },
          },
          session: {
            create: {
              before: async (session, c) => {
                if (c?.path !== "/desktop/exchange") return;
                if ((await activeBan(adapter, session.userId))?.kind === "account")
                  throw refuse(
                    "This account is banned. Sign in on Sprocket's website to see why.",
                    "FORBIDDEN",
                    BANNED,
                  );
              },
            },
          },
        },
      },
    }),
    hooks: {
      before: [
        {
          // Only the site's own server can call an endpoint without a path.
          matcher: (c) => !!c.path && !ALLOWED.has(c.path),
          handler: createAuthMiddleware(async (c) => {
            for (const { id } of await peopleIn(c)) {
              if ((await activeBan(c.context.adapter, id))?.kind !== "account") continue;
              if (c.method === "GET" && c.headers?.get("accept")?.includes("text/html"))
                throw c.redirect(new URL("/banned", c.context.baseURL).href);
              throw refuse("This account is banned.", "FORBIDDEN", BANNED);
            }
          }),
        },
      ],
    },
    endpoints: {
      giveBan: createAuthEndpoint.serverOnly(
        {
          method: "POST",
          body: z.object({
            userId: z.string().min(1),
            kind: z.enum(["sharing", "account"]),
            reason: z.string(),
          }),
          use: [sessionMiddleware],
        },
        async (c) => {
          await staffOnly(c, "ban");
          const { adapter, internalAdapter } = c.context;
          const { userId, kind } = c.body;
          const reason = c.body.reason.trim();
          if (!reason) throw refuse("Write the reason.");
          if (reason.length > MOST_REASON) throw refuse("That reason is too long.");
          const person = (await internalAdapter.findUserById(userId)) as Person | null;
          if (!person) throw refuse("That account doesn't exist anymore.", "NOT_FOUND");
          if (await options.isStaff(person)) throw refuse("A staff account can't be banned.");

          const mine = await historyOf(adapter, person.id);
          const now = strongest(mine);
          if (now?.kind === "account") throw refuse("That account is banned already.", "CONFLICT");
          if (now && kind === "sharing")
            throw refuse("That account can't share for a week already.", "CONFLICT");
          const people = [{ person, history: mine }];
          for (const other of await sameInbox(adapter, person)) {
            const history = await historyOf(adapter, other.id);
            const theirs = strongest(history);
            if (theirs?.kind !== "account" && !(theirs && kind === "sharing"))
              people.push({ person: other, history });
          }

          const createdAt = new Date();
          const until = kind === "sharing" ? new Date(createdAt.getTime() + WEEK) : null;
          const ids = people.map((p) => p.person.id);
          await tellAll(adapter, ids, { until });
          const saved: BanRow[] = [];
          let failure: unknown;
          for (const { person: each, history } of people)
            try {
              saved.push(await save(adapter, each, history, { kind, reason, createdAt, until }));
            } catch (error) {
              console.error("Couldn't save a ban.", error);
              failure ??= error;
            }
          for (const id of ids) await settle(adapter, id, { until });
          const [first] = saved;
          if (first?.userId !== person.id)
            throw refuse(
              "Couldn't save it. Someone else may have changed this account just now. Reload the page.",
              "CONFLICT",
            );
          if (failure)
            throw refuse(
              "That account is done, but another one with the same email isn't. Reload the page.",
              "CONFLICT",
            );

          let emailed: boolean | null = null;
          if (hasInbox(person.email))
            emailed = await options.send(banMail(person.email, person.username ?? "", first)).then(
              () => true,
              (error: unknown) => {
                console.error("Couldn't email someone about a ban.", error);
                return false;
              },
            );
          /** `emailed` is null for an account that has no email. */
          return { emailed, accounts: saved.length };
        },
      ),

      /** Ends it for all of the person's accounts, because they were given it together. */
      liftBan: createAuthEndpoint.serverOnly(
        { method: "POST", body: z.object({ id: z.string() }), use: [sessionMiddleware] },
        async (c) => {
          await staffOnly(c, "ban");
          const { adapter } = c.context;
          const row = await adapter.findOne<BanRow>({
            model: "ban",
            where: [{ field: "id", value: c.body.id }],
          });
          if (!row || !isActive(row)) throw refuse("That one ended already.", "CONFLICT");
          const hashes = await adapter.findMany<{ hash: string }>({
            model: "bannedIdentity",
            where: [{ field: "banId", value: row.id }],
            limit: 1000,
          });
          const together = await activeWith(
            adapter,
            hashes.map(({ hash }) => hash),
          );
          const rows = [row, ...together.filter((other) => other.id !== row.id)];
          const ids = [...new Set(rows.map((ban) => ban.userId))];
          await tellAll(adapter, ids, null);
          const liftedAt = new Date();
          try {
            for (const ban of rows) {
              await adapter.update({
                model: "ban",
                where: [{ field: "id", value: ban.id }],
                update: { liftedAt },
              });
              if (ban.kind === "account") await setAppsOff(adapter, ban.userId, false);
            }
          } finally {
            for (const id of ids) await settle(adapter, id, null);
          }
          return { accounts: ids.length };
        },
      ),

      /** For the Reports page: everyone under one now, and what the owners there had before. */
      reviewBans: createAuthEndpoint.serverOnly(
        {
          method: "POST",
          body: z.object({ userIds: z.array(z.string()) }),
          use: [sessionMiddleware],
        },
        async (c) => {
          await staffOnly(c, "review");
          const { adapter } = c.context;
          const open = { field: "liftedAt", value: null };
          const list = (where: { field: string; value: Date | null; operator?: "gt" }) =>
            adapter.findMany<BanRow>({
              model: "ban",
              where: [open, where],
              sortBy: { field: "createdAt", direction: "desc" },
              limit: 1000,
            });
          const active = [
            ...(await list({ field: "until", value: null })),
            ...(await list({ field: "until", operator: "gt", value: new Date() })),
          ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
          const history = await findIn<BanRow>(adapter, "ban", "userId", c.body.userIds);
          const people = new Map(
            (
              await findIn<Person>(adapter, "user", "id", [
                ...active.map((ban) => ban.userId),
                ...c.body.userIds,
              ])
            ).map((person) => [person.id, person]),
          );
          const staff = new Set<string>();
          for (const person of people.values())
            if (await options.isStaff(person)) staff.add(person.id);
          const owners = c.body.userIds.map((userId) => {
            const theirs = history.filter((ban) => ban.userId === userId);
            const weeks = theirs
              .filter((ban) => ban.kind === "sharing" && !ban.liftedAt)
              .map((ban) => new Date(ban.createdAt).getTime());
            const person = people.get(userId);
            return {
              userId,
              now: strongest(theirs)?.kind ?? null,
              /** When they last had a week without sharing, if it wasn't taken back. */
              week: weeks.length ? Math.max(...weeks) : null,
              staff: staff.has(userId),
              exists: !!person,
            };
          });
          return {
            active: active.map((ban) => ({
              id: ban.id,
              kind: ban.kind,
              reason: ban.reason,
              username: people.get(ban.userId)?.username ?? ban.username,
              deleted: !people.has(ban.userId),
              since: new Date(ban.createdAt).getTime(),
              until: ban.until ? new Date(ban.until).getTime() : null,
            })),
            owners,
          };
        },
      ),
    },
  } satisfies BetterAuthPlugin;
}

/**
 * Google and GitHub sign-up saves the person before their provider account, and D1 can't undo that.
 * A person without any way to sign in is one that sign-up was still making.
 */
async function dropHalfMade(adapter: Adapter, userId: string) {
  const mine = [{ field: "userId", value: userId }];
  for (const model of ["account", "passkey", "session"])
    if (await adapter.findOne({ model, where: mine })) return;
  const where = [{ field: "id", value: userId }];
  const user = await adapter.findOne<{ createdAt: Date }>({ model: "user", where });
  if (user && Date.now() - new Date(user.createdAt).getTime() < 60_000)
    await adapter.delete({ model: "user", where });
}
