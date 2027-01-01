import { and, asc, eq, isNotNull, isNull, lte, sql } from "void/db";
import { ban, managedAccount, organization, user } from "../../../db/schema.ts";
import { GRACE_DAYS, openest, UNANSWERED_DAYS, type Leaving } from "../organizations/managed.ts";
import type { Mail } from "./email.ts";
import { endMembership } from "./managed.ts";
import type { OrgDatabase } from "./orgAccess.ts";

// The daily job's part of accounts that an organization managed (ADR 0109): it ends people's time,
// emails them, and deletes an account after the grace period.

const DAY = 24 * 60 * 60 * 1000;
/** Before the end of someone's time, and before their account is deleted. */
const SOON = 30 * DAY;
const LAST = 7 * DAY;
/** Most of a day's emails stay free for passwords. Whoever is left out gets theirs the next day, and more time. */
export const MAILS_A_DAY = 40;
export const DELETIONS_A_DAY = 25;

export interface ManagedWorld {
  db: OrgDatabase;
  send: (mail: Mail) => Promise<void>;
  /** Deletes what the studio keeps. False when it didn't. */
  forget: (userId: string) => Promise<boolean>;
  origin: string;
  now?: number;
}

/** After the last day of someone's time. */
export async function endDue({ db, now = Date.now() }: Pick<ManagedWorld, "db" | "now">) {
  const due = await db
    .select({ id: managedAccount.userId, org: organization })
    .from(managedAccount)
    .innerJoin(organization, eq(organization.id, managedAccount.organizationId))
    .where(and(isNull(managedAccount.leftAt), lte(managedAccount.endsAt, new Date(now))))
    .limit(5000);
  for (const id of new Set(due.map(({ org }) => org.id))) {
    const people = due.filter(({ org }) => org.id === id);
    await endMembership(
      db,
      people[0]!.org,
      people.map((person) => person.id),
      now,
    );
  }
  return due.length;
}

const long = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" });

interface About {
  organization: string;
  username: string;
  origin: string;
  rule: Leaving;
  approved: boolean;
  site: string;
}

/** How to keep the account, or that they can't. */
const how = ({ rule, approved, organization, site }: About) =>
  rule === "allowed" || approved
    ? `To keep it, turn it into a personal account. Your projects, lesson progress, and settings stay:
${site}/dashboard/account

You need an email of your own for that. If you're under 13, a parent or guardian has to agree instead, with their email.`
    : rule === "request"
      ? `To keep it, ask ${organization} on your Account page. If they agree, you can turn it into a personal account:
${site}/dashboard/account`
      : `${organization} doesn't let people keep these accounts. Download your data before then:
${site}/dashboard/account#download`;

const signIn = (site: string) =>
  `If you can't sign in the way you did before, open ${site}/signin, choose Forgot Your Password, and enter this email address.`;

function endingMail(about: About, lastDay: Date) {
  const { organization, username, origin } = about;
  return {
    subject: `Your time in ${organization} on Sprocket ends on ${long.format(lastDay)}`,
    text:
      origin === "personal"
        ? `The Sprocket account "${username}" is in ${organization} until ${long.format(lastDay)}. After that it's yours alone again, with everything in it.`
        : `${organization} manages the Sprocket account "${username}". Your time there ends on ${long.format(lastDay)}, and the account is deleted ${GRACE_DAYS} days later.

${how(about)}`,
  };
}

function leftMail(about: About, until: Date) {
  const { organization, username, origin, site } = about;
  return origin === "personal"
    ? {
        subject: `${organization} doesn't manage your Sprocket account anymore`,
        text: `The Sprocket account "${username}" is yours alone again, with everything in it. You keep the extra courses you had through ${organization} until ${long.format(until)}.

We signed you out everywhere. Sign in the way you did before you joined:
${site}/signin`,
      }
    : {
        subject: `Your Sprocket account will be deleted on ${long.format(until)}`,
        text: `Your time in ${organization} ended, and it doesn't manage the Sprocket account "${username}" anymore. The account is deleted on ${long.format(until)}.

${how(about)}

${signIn(site)}`,
      };
}

const reminder = (about: About, until: Date) => ({
  subject: `Your Sprocket account will be deleted on ${long.format(until)}`,
  text: `The Sprocket account "${about.username}" is deleted on ${long.format(until)}, with its projects in Sprocket Cloud and its lesson progress. This can't be undone.

${how(about)}

${signIn(about.site)}`,
});

const rows = (db: OrgDatabase) =>
  db
    .select({
      managed: managedAccount,
      name: organization.name,
      policy: organization.leaving,
      email: user.email,
      username: user.username,
    })
    .from(managedAccount)
    .innerJoin(user, eq(user.id, managedAccount.userId))
    .leftJoin(organization, eq(organization.id, managedAccount.organizationId));

type Found = Awaited<ReturnType<ReturnType<typeof rows>["execute"]>>[number];

const aboutOf = (
  { managed, name, policy, username }: Pick<Found, "managed" | "name" | "policy" | "username">,
  site: string,
): About => ({
  organization: name ?? managed.organizationName,
  username: username ?? "",
  origin: managed.origin,
  rule: managed.origin === "personal" ? "allowed" : openest(managed.policy, policy),
  approved: managed.request === "approved",
  site,
});

/** 1 after they left, 2 a month before the end, and 3 a week before it. An account that's personal only gets the first. */
const stage = sql<number>`case
  when ${managedAccount.mailed} = 0 then 1
  when ${managedAccount.mailed} = 1 then 2 else 3 end`;

/** The emails that are due, the most urgent first. */
export async function mailManaged(
  { db, send, origin, now = Date.now() }: Omit<ManagedWorld, "forget">,
  only?: string[],
) {
  const at = new Date(now);
  const mine =
    only && sql`${managedAccount.userId} in (select value from json_each(${JSON.stringify(only)}))`;
  const left = await rows(db)
    .where(
      and(
        mine,
        isNotNull(managedAccount.leftAt),
        sql`case ${stage}
          when 1 then 1
          when 2 then ${managedAccount.personalAt} is null and ${managedAccount.deleteAt} <= ${now + SOON}
          else ${managedAccount.mailed} = 2 and ${managedAccount.personalAt} is null
            and ${managedAccount.deleteAt} <= ${now + LAST} end`,
      ),
    )
    .orderBy(asc(managedAccount.deleteAt))
    .limit(MAILS_A_DAY);
  const ending = only
    ? []
    : await rows(db)
        .where(
          and(
            isNull(managedAccount.leftAt),
            isNull(managedAccount.endMailedAt),
            lte(managedAccount.endsAt, new Date(now + SOON)),
          ),
        )
        .orderBy(asc(managedAccount.endsAt))
        .limit(MAILS_A_DAY);
  let sent = 0;
  const mail = async (row: Found, { subject, text }: { subject: string; text: string }) => {
    const to = [row.email, row.managed.personalEmail].filter((email) => email !== null);
    for (const email of to) {
      // A child's account has a made-up address.
      if (email.endsWith(".invalid")) continue;
      await send({ kind: "notice", to: email, subject, text });
      sent++;
    }
  };
  try {
    for (const row of left) {
      if (sent >= MAILS_A_DAY) return sent;
      const about = aboutOf(row, origin);
      // A late email moves the end, so nobody has less time than it says.
      const until = new Date(
        row.managed.mailed === 2
          ? Math.max(row.managed.deleteAt!.getTime(), now + LAST)
          : row.managed.deleteAt!.getTime(),
      );
      await mail(row, row.managed.mailed ? reminder(about, until) : leftMail(about, until));
      await db
        .update(managedAccount)
        .set({ mailed: row.managed.mailed + 1, mailedAt: at, deleteAt: until })
        .where(
          and(
            eq(managedAccount.userId, row.managed.userId),
            eq(managedAccount.leftAt, row.managed.leftAt!),
          ),
        );
    }
    for (const row of ending) {
      if (sent >= MAILS_A_DAY) return sent;
      await mail(
        row,
        endingMail(aboutOf(row, origin), new Date(row.managed.endsAt!.getTime() - DAY)),
      );
      await db
        .update(managedAccount)
        .set({ endMailedAt: at })
        .where(eq(managedAccount.userId, row.managed.userId));
    }
  } catch (error) {
    console.error("Couldn't email someone about their time in an organization.", error);
  }
  return sent;
}

/** They can't open Sprocket to keep the account, so not doing it says nothing. */
const banned = (now: number) => sql`exists (select 1 from ${ban} where ${ban.userId} = ${user.id}
  and ${ban.kind} = 'account' and ${ban.liftedAt} is null
  and (${ban.until} is null or ${ban.until} > ${now}))`;

/** Never an account that was someone's own, and never before a week after the last email. */
export async function deleteLeft({ db, forget, now = Date.now() }: ManagedWorld) {
  const dueNow = (id?: string) =>
    db
      .select({ id: user.id })
      .from(managedAccount)
      .innerJoin(user, eq(user.id, managedAccount.userId))
      .where(
        and(
          id === undefined ? undefined : eq(user.id, id),
          eq(managedAccount.origin, "organization"),
          isNotNull(managedAccount.leftAt),
          isNull(managedAccount.personalAt),
          eq(managedAccount.mailed, 3),
          lte(managedAccount.mailedAt, new Date(now - LAST)),
          sql`${managedAccount.deleteAt} + case when ${managedAccount.request} = 'asked'
            then ${UNANSWERED_DAYS * DAY} else 0 end <= ${now}`,
          sql`not ${banned(now)}`,
        ),
      )
      .orderBy(asc(managedAccount.deleteAt))
      .limit(DELETIONS_A_DAY);
  let deleted = 0;
  for (const { id } of await dueNow()) {
    // Each one takes a while, and they can turn it into a personal one until their turn.
    if (!(await dueNow(id)).length) continue;
    if (!(await forget(id))) {
      console.error("The studio didn't delete the data of an account that left an organization.");
      continue;
    }
    await db.delete(user).where(eq(user.id, id));
    deleted++;
  }
  return deleted;
}

/** A personal account's row, once the courses it kept have ended. */
export async function forgetLeft({ db, now = Date.now() }: Pick<ManagedWorld, "db" | "now">) {
  const gone = await db
    .delete(managedAccount)
    .where(
      and(
        isNotNull(managedAccount.personalAt),
        lte(managedAccount.deleteAt, new Date(now)),
        eq(managedAccount.sharesPaused, false),
      ),
    )
    .returning({ id: managedAccount.userId });
  return gone.length;
}
