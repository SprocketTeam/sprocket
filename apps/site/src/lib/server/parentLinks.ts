import { and, eq, gt, isNotNull, isNull, not, or } from "void/db";
import { alias } from "void/schema-d1";
import { parentLink, user, verification } from "../../../db/schema.ts";
import { PageError } from "../pageError.ts";
import { thisMonth } from "./age.ts";
import { tidyEmail } from "./bansIdentity.ts";
import { parentEmail } from "./childAccounts.ts";
import type { Mail } from "./email.ts";
import { takeTurn } from "./follows.ts";
import type { OrgDatabase } from "./orgAccess.ts";
import { isLive, isOff } from "./parentLinkState.ts";
import { hashOf, newToken, TOKEN } from "./secrets.ts";

// A parent who sees the lesson progress of someone from 13 to 17, and manages nothing. The teen asks,
// and either one ends it.

type Reader = Pick<OrgDatabase, "select">;

const DAY = 24 * 60 * 60 * 1000;
export const REQUEST_DAYS = 7;
/** For one teen, and for one address. */
export const ASKS_A_DAY = 3;
/** Of the emails that children's requests need too (`MAIL_ROOM` in `email.ts`). */
export const MAILS_A_DAY = 40;
const REFUSED_DAYS = 30;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const GONE = "This link doesn't work anymore.";
const NOT_YOURS = "That account isn't here.";

const refusedKey = async (email: string) => `parent-link:${await hashOf(email)}:refused`;

/** The teen, if this account can have a parent who sees its lessons. */
async function teenFrom(db: Reader, me: string, now: number) {
  const [person] = await db
    .select()
    .from(user)
    .where(and(eq(user.id, me), not(isOff(db, user.id, now)!)));
  if (person?.ageGroup !== "teen") return null;
  return person.adultFrom && person.adultFrom <= thisMonth(new Date(now)) ? null : person;
}

/** The address whose requests they can answer, if any. */
async function answersFor(db: Reader, me: string, now: number) {
  const [person] = await db
    .select()
    .from(user)
    .where(and(eq(user.id, me), not(isOff(db, user.id, now)!)));
  return person ? parentEmail(person) : null;
}

const askMail = (username: string, to: string, link: string): Mail => ({
  kind: "child",
  to,
  subject: `${username} wants to show you their lessons on Sprocket`,
  text: `The person with the Sprocket account "${username}" gave this address as their parent's or guardian's. Sprocket is a studio for learning to code by making games and apps.

They want you to see their lessons. You would see their username, the lessons they started and finished, when, and how many wrong tries each lesson took. You wouldn't see their projects, files, or settings, and you couldn't change anything in their account.

Open this link to allow it or say no. To see the lessons, you need a Sprocket account with this address, and you have to be 18 or older:
${link}

Both of you can end this at any time.

If you ignore this email, nothing happens. The request ends after ${REQUEST_DAYS} days, and then we delete it and your address. If you don't know who asked, choose Don't Allow or ignore this email.`,
});

/** The answer never says whether the address has an account. */
export async function askParent(
  db: OrgDatabase,
  me: string,
  typed: string,
  { send, site }: { send: (mail: Mail) => Promise<void>; site: string },
  now = Date.now(),
) {
  const teen = await teenFrom(db, me, now);
  if (!teen) throw new PageError(403, "This account can't add a parent.");
  if (!teen.emailVerified) throw new PageError(403, "Verify your email first.");
  const email = typed.trim().toLowerCase();
  if (!EMAIL.test(email) || email.length > 320) throw new PageError(400, "Enter an email address.");
  if (tidyEmail(email) === tidyEmail(teen.email))
    throw new PageError(400, "Use a parent's or guardian's email, not yours.");

  const mine = eq(parentLink.userId, me);
  await db.delete(parentLink).where(and(mine, not(isLive(db, now))));
  const added = () => new PageError(409, "You have a parent on this account already.");
  const [linked] = await db
    .select({ id: parentLink.id })
    .from(parentLink)
    .where(and(mine, isNotNull(parentLink.parentId)));
  if (linked) throw added();

  const [refused] = await db
    .select({ id: verification.id })
    .from(verification)
    .where(
      and(
        eq(verification.identifier, await refusedKey(email)),
        gt(verification.expiresAt, new Date(now)),
      ),
    );
  if (refused) throw new PageError(403, "We can't email that address now. Use another one.");
  if (
    !(await takeTurn(db, me, "parent-link", ASKS_A_DAY, now)) ||
    !(await takeTurn(db, await hashOf(email), "parent-link-to", ASKS_A_DAY, now)) ||
    !(await takeTurn(db, "all", "parent-link", MAILS_A_DAY, now))
  )
    throw new PageError(429, "Too many requests. Try again tomorrow.");

  const secret = newToken();
  // Asking again replaces the request before, and its link.
  const request = {
    id: crypto.randomUUID(),
    email,
    tokenHash: await hashOf(secret),
    createdAt: new Date(now),
    expiresAt: new Date(now + REQUEST_DAYS * DAY),
  };
  const saved = await db
    .insert(parentLink)
    .values({ userId: me, ...request })
    .onConflictDoUpdate({
      target: parentLink.userId,
      set: request,
      setWhere: isNull(parentLink.parentId),
    })
    .returning({ id: parentLink.id });
  if (!saved.length) throw added();
  try {
    // After `#`, which browsers never send, so it isn't in any server's logs.
    await send(askMail(teen.username ?? "", email, `${site}/see-lessons#${secret}`));
  } catch (error) {
    console.error("Couldn't email a teen's parent.", error);
    await db.delete(parentLink).where(eq(parentLink.id, request.id));
    throw new PageError(503, "Couldn't send the email. Try again.");
  }
}

/** For the teen's Account page. Null for an account that can't have one. */
export async function parentOf(db: Reader, me: string, now = Date.now()) {
  if (!(await teenFrom(db, me, now))) return null;
  const [row] = await db
    .select({ link: parentLink, username: user.username })
    .from(parentLink)
    .leftJoin(user, eq(user.id, parentLink.parentId))
    .where(and(eq(parentLink.userId, me), isLive(db, now)));
  return {
    link: row
      ? {
          email: row.link.email,
          /** Null until they accept. */
          parent: row.link.agreedAt
            ? { username: row.username ?? "", since: row.link.agreedAt.toISOString() }
            : null,
        }
      : null,
  };
}

const byToken = async (db: Reader, token: string, now: number) => {
  if (!TOKEN.test(token)) throw new PageError(404, GONE);
  const [row] = await db
    .select({ id: parentLink.id, email: parentLink.email, username: user.username })
    .from(parentLink)
    .innerJoin(user, eq(user.id, parentLink.userId))
    .where(
      and(
        eq(parentLink.tokenHash, await hashOf(token)),
        isNull(parentLink.parentId),
        isLive(db, now),
      ),
    );
  if (!row) throw new PageError(404, GONE);
  return row;
};

/** What an emailed link is about. */
export async function openRequest(
  db: Reader,
  token: string,
  viewer: { id: string; email: string; emailVerified: boolean; ageGroup?: string | null } | null,
  now = Date.now(),
) {
  const { email, username } = await byToken(db, token, now);
  const why = async () => {
    if (!viewer) return null;
    if (viewer.email.toLowerCase() !== email) return "email" as const;
    if (viewer.ageGroup !== "adult") return "age" as const;
    // The Children page asks them to verify it.
    if (!viewer.emailVerified) return null;
    return (await answersFor(db, viewer.id, now)) ? null : ("managed" as const);
  };
  /** Why the account that's signed in can't accept it, if it can't. */
  return { username: username ?? "", problem: await why() };
}

async function refuse(db: OrgDatabase, { id, email }: { id: string; email: string }, now: number) {
  const at = new Date(now);
  await db.batch([
    db.delete(parentLink).where(and(eq(parentLink.id, id), isNull(parentLink.parentId))),
    // Only a hash, so that nobody can keep asking them.
    db.insert(verification).values({
      id: crypto.randomUUID(),
      identifier: await refusedKey(email),
      value: "refused",
      expiresAt: new Date(now + REFUSED_DAYS * DAY),
      createdAt: at,
      updatedAt: at,
    }),
  ]);
}

export const refuseByToken = async (db: OrgDatabase, token: string, now = Date.now()) =>
  refuse(db, await byToken(db, token, now), now);

/** The requests that a parent can answer, and the teens whose lessons they see. */
export async function teensFor(db: Reader, me: string, now = Date.now()) {
  const email = await answersFor(db, me, now);
  const about = { id: parentLink.id, username: user.username, since: parentLink.agreedAt };
  const list = (where: ReturnType<typeof and>) =>
    db
      .select(about)
      .from(parentLink)
      .innerJoin(user, eq(user.id, parentLink.userId))
      .where(and(where, isLive(db, now)))
      .orderBy(user.username);
  const [requests, teens] = await Promise.all([
    email ? list(and(eq(parentLink.email, email), isNull(parentLink.parentId))) : [],
    list(eq(parentLink.parentId, me)),
  ]);
  return {
    requests: requests.map(({ id, username }) => ({ id, username: username ?? "" })),
    teens: teens.map(({ id, username, since }) => ({
      id,
      username: username ?? "",
      since: since!.toISOString(),
    })),
  };
}

export async function seesTeens(db: Reader, me: string, now = Date.now()) {
  const { requests, teens } = await teensFor(db, me, now);
  return requests.length + teens.length > 0;
}

export async function answerRequest(
  db: OrgDatabase,
  me: string,
  id: string,
  allow: boolean,
  now = Date.now(),
) {
  const email = await answersFor(db, me, now);
  const open = and(eq(parentLink.id, id), isNull(parentLink.parentId), isLive(db, now));
  const [row] = email
    ? await db
        .select({ id: parentLink.id, email: parentLink.email, teens: user.email })
        .from(parentLink)
        .innerJoin(user, eq(user.id, parentLink.userId))
        .where(and(open, eq(parentLink.email, email)))
    : [];
  if (!row) throw new PageError(404, "This request isn't here anymore.");
  if (!allow) return refuse(db, row, now);
  // The teen can have changed theirs to this one since they asked.
  if (tidyEmail(row.teens) === tidyEmail(row.email))
    throw new PageError(403, "This is the teen's own email. A parent or guardian has to accept.");
  const saved = await db
    .update(parentLink)
    .set({ parentId: me, agreedAt: new Date(now), expiresAt: null, tokenHash: null })
    .where(open)
    .returning({ id: parentLink.id });
  if (!saved.length) throw new PageError(404, "This request isn't here anymore.");
}

/** The same answer for a teen who isn't theirs and one who doesn't exist. `userId` stays on the server. */
export async function teenOf(db: Reader, me: string, id: string, now = Date.now()) {
  const [row] = await db
    .select({ userId: user.id, username: user.username, since: parentLink.agreedAt })
    .from(parentLink)
    .innerJoin(user, eq(user.id, parentLink.userId))
    .where(and(eq(parentLink.id, id), eq(parentLink.parentId, me), isLive(db, now)));
  if (!row) throw new PageError(404, NOT_YOURS);
  return { userId: row.userId, username: row.username ?? "", since: row.since!.toISOString() };
}

/** The teen takes back a request, or stops a parent from seeing their lessons. */
export const removeParent = async (db: OrgDatabase, me: string) =>
  void (await db.delete(parentLink).where(eq(parentLink.userId, me)));

/** The parent stops seeing a teen's lessons. */
export const removeTeen = async (db: OrgDatabase, me: string, id: string) =>
  void (await db.delete(parentLink).where(and(eq(parentLink.id, id), eq(parentLink.parentId, me))));

export const endLinksOf = async (db: Pick<OrgDatabase, "delete">, userId: string) =>
  void (await db
    .delete(parentLink)
    .where(or(eq(parentLink.userId, userId), eq(parentLink.parentId, userId))));

/** For Download My Data, of both people. */
export async function parentLinkData(db: Reader, me: string, now = Date.now()) {
  const parent = alias(user, "parent");
  const rows = await db
    .select({ link: parentLink, teen: user.username, parent: parent.username })
    .from(parentLink)
    .innerJoin(user, eq(user.id, parentLink.userId))
    .leftJoin(parent, eq(parent.id, parentLink.parentId))
    .where(and(or(eq(parentLink.userId, me), eq(parentLink.parentId, me)), isLive(db, now)));
  const mine = rows.find(({ link }) => link.userId === me);
  return {
    parentWhoSeesYourLessons: mine && {
      email: mine.link.email,
      username: mine.parent,
      asked: mine.link.createdAt.toISOString(),
      accepted: mine.link.agreedAt?.toISOString() ?? null,
    },
    teensWhoseLessonsYouSee: rows
      .filter(({ link }) => link.parentId === me)
      .map(({ link, teen }) => ({ username: teen, accepted: link.agreedAt!.toISOString() })),
  };
}
