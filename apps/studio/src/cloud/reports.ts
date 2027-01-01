import { waitUntil } from "cloudflare:workers";
import { REPORT_REASONS, SHARE_LIMITS } from "@sprocket/course";
import { and, db, desc, eq, inArray, isNotNull, isNull, max, or } from "void/db";
import { sharedProject, shareReport } from "../../db/schema.ts";
import { siteAccount } from "../account/session.ts";
import { askSite } from "./askSite.ts";
import { bump } from "./budget.ts";
import { overLimit } from "./projects.ts";
import { alertDue, isSevere, weighReports, type AlertLevel } from "./reportWeight.ts";
import {
  endedByOwner,
  endShare,
  fail,
  fromElsewhere,
  NO_STORE,
  OPEN,
  type Share,
} from "./shareStore.ts";
import { makePass, reporterIn } from "./sharePass.ts";
import { dropReported, keepReported } from "./shareVersions.ts";
import { firstToday, visitorOver } from "./visitors.ts";

// Server only: reports of shared projects, what they do by themselves, and staff's part (ADR 0085).

const DAY = 24 * 60 * 60 * 1000;

/** Starts the id of a report from someone who already reported that project that day. Staff see it, and it weighs nothing. */
const REPEAT = "repeat-";

const LIGHT = {
  id: shareReport.id,
  shareId: shareReport.shareId,
  reason: shareReport.reason,
  createdAt: shareReport.createdAt,
};
type LightReport = Pick<typeof shareReport.$inferSelect, "id" | "reason" | "createdAt">;

const weighed = ({ id, reason, createdAt }: LightReport) => ({
  reason,
  at: createdAt.getTime(),
  repeat: id.startsWith(REPEAT),
});

/** Whether staff looked at reports of the version that's shared now, and left it up. */
async function clearedByStaff(share: Share): Promise<boolean> {
  const [last] = await db
    .select({ at: max(shareReport.resolvedAt) })
    .from(shareReport)
    .where(eq(shareReport.shareId, share.id));
  return !!last?.at && last.at.getTime() >= share.updatedAt.getTime();
}

/** `POST /api/shared/<id>/report`, open to anyone. */
export async function report(request: Request, share: Share): Promise<Response> {
  const text = await request.text();
  if (text.length > SHARE_LIMITS.details * 4 + 600) return fail("That's too long.", 413, OPEN);
  let body: { reason?: unknown; details?: unknown; version?: unknown; as?: unknown } | null;
  try {
    body = JSON.parse(text) as typeof body;
  } catch {
    return fail("Send JSON.", 400, OPEN);
  }
  const reason = REPORT_REASONS.find((r) => r.id === body?.reason);
  if (!reason) return fail("Pick a reason.", 400, OPEN);
  const details =
    typeof body?.details === "string" ? body.details.trim().slice(0, SHARE_LIMITS.details) : "";
  if (reason.ask && !details) return fail(`Fill in "${reason.ask}"`, 400, OPEN);
  if (await visitorOver(request, "report", SHARE_LIMITS.reportsPerHour))
    return fail("Too many reports. Try again in a while.", 429, OPEN);

  const repeat = !(await firstToday(request, `report:${share.id}`));
  const now = new Date();
  const mine = {
    id: `${repeat ? REPEAT : ""}${crypto.randomUUID()}`,
    reason: reason.id,
    createdAt: now,
  };
  const waiting: LightReport[] = await db
    .select(LIGHT)
    .from(shareReport)
    .where(and(eq(shareReport.shareId, share.id), isNull(shareReport.resolvedAt)));
  // Past this many, another one says nothing new. Repeats and other reasons can't use up the room.
  const alike = waiting.filter(
    (r) => r.reason === reason.id && r.id.startsWith(REPEAT) === repeat,
  ).length;
  if (alike < SHARE_LIMITS.openReports) {
    // The version on the reporter's screen, which its maker may have replaced since.
    const version = Number(body?.version);
    const seen =
      Number.isInteger(version) && version > 0 && version < share.version ? version : share.version;
    const kept = await keepReported(share, seen).catch((error: unknown) => {
      console.error("Couldn't keep a reported version.", error);
      return false;
    });
    await db.insert(shareReport).values({
      ...mine,
      shareId: share.id,
      version: seen,
      kept,
      details,
      reporterId: await reporterIn(body?.as),
    });
  }

  const all = [...waiting, mine];
  let hidden = false;
  if (!repeat) {
    const { hides } = weighReports(all.map(weighed), {
      views: share.views,
      cleared: await clearedByStaff(share),
      now: now.getTime(),
    });
    if (hides) {
      const rows = await db
        .update(sharedProject)
        .set({ hiddenAt: now })
        .where(
          and(
            eq(sharedProject.id, share.id),
            isNull(sharedProject.hiddenAt),
            isNull(sharedProject.removedAt),
          ),
        )
        .returning({ id: sharedProject.id });
      hidden = rows.length > 0;
    }
  }

  const severeBefore = waiting.filter((r) => isSevere(r.reason)).map((r) => r.createdAt.getTime());
  const level: AlertLevel = hidden ? "hidden" : isSevere(reason.id) ? "severe" : "new";
  const due = alertDue(level, {
    alertedAt: share.alertedAt?.getTime() ?? null,
    severeAt: severeBefore.length ? Math.min(...severeBefore) : null,
    now: now.getTime(),
  });
  if (due) waitUntil(alertStaff(share, level, reason.id, all).catch(logAlert));
  return Response.json({ ok: true }, { headers: OPEN });
}

const logAlert = (error: unknown) => console.error("Couldn't tell staff about a report.", error);

/** So that many small reports can't use up the day's emails before a severe one comes. */
const SMALL_ALERTS_PER_DAY = 10;

async function alertStaff(
  share: Share,
  level: AlertLevel,
  reason: string,
  reports: LightReport[],
): Promise<void> {
  const now = new Date();
  // Whoever changes the time sends the email, so two reports at once don't send two.
  const claimed = await db
    .update(sharedProject)
    .set({ alertedAt: now })
    .where(
      and(
        eq(sharedProject.id, share.id),
        level === "hidden"
          ? undefined
          : share.alertedAt
            ? eq(sharedProject.alertedAt, share.alertedAt)
            : isNull(sharedProject.alertedAt),
      ),
    )
    .returning({ id: sharedProject.id });
  if (!claimed.length) return;
  const tooMany =
    level === "new" &&
    (await bump("alerts:small", Math.floor(now.getTime() / DAY))) > SMALL_ALERTS_PER_DAY;
  const counts: Record<string, number> = {};
  for (const r of reports) counts[r.reason] = (counts[r.reason] ?? 0) + 1;
  const answer = tooMany
    ? null
    : await askSite("/api/staff-alert", {
        level,
        name: share.name,
        reason,
        counts,
        views: share.views,
      });
  if (answer?.ok) return;
  if (!tooMany) logAlert(answer?.status ?? "The site didn't answer.");
  // The next report tries again.
  await db
    .update(sharedProject)
    .set({ alertedAt: share.alertedAt })
    .where(and(eq(sharedProject.id, share.id), eq(sharedProject.alertedAt, now)));
}

/** A hidden project gets no more reports, so if its email failed, visits to it try again. */
export async function remindStaff(share: Share): Promise<void> {
  const { hiddenAt, alertedAt } = share;
  if (!hiddenAt || share.removedAt || (alertedAt && alertedAt >= hiddenAt)) return;
  if (await overLimit(`alert:${share.id}`, 1)) return;
  const waiting: LightReport[] = await db
    .select(LIGHT)
    .from(shareReport)
    .where(and(eq(shareReport.shareId, share.id), isNull(shareReport.resolvedAt)))
    .orderBy(desc(shareReport.createdAt));
  if (waiting[0])
    waitUntil(alertStaff(share, "hidden", waiting[0].reason, waiting).catch(logAlert));
}

/** The site gave someone a new username, so what they shared stops showing the old one. */
async function renameOwner(body: { username?: unknown; newUsername?: unknown }) {
  const { username, newUsername } = body;
  if (typeof username !== "string" || typeof newUsername !== "string" || !username || !newUsername)
    return fail("Enter a username.", 400);
  await db
    .update(sharedProject)
    .set({ username: newUsername })
    .where(eq(sharedProject.username, username));
  return Response.json({ ok: true }, { headers: NO_STORE });
}

const MOST_WEIGHED = 5000;
const MOST_PROJECTS = 60;
const MOST_REPORTS = 1000;
/** For one project. The counts say how many there are. */
const MOST_SHOWN = 50;

function byShare<R extends { shareId: string }>(reports: R[]): Map<string, R[]> {
  const groups = new Map<string, R[]>();
  for (const report of reports) {
    const group = groups.get(report.shareId);
    if (group) group.push(report);
    else groups.set(report.shareId, [report]);
  }
  return groups;
}

/** Projects that wait for staff, the hidden ones first and then by weight, and after them the ones that were taken down. */
async function reportedProjects() {
  const now = Date.now();
  const open = await db
    .select(LIGHT)
    .from(shareReport)
    .where(isNull(shareReport.resolvedAt))
    .orderBy(desc(shareReport.createdAt))
    .limit(MOST_WEIGHED);
  const waiting = byShare(open);
  const shares = await db
    .select()
    .from(sharedProject)
    .where(
      or(
        isNotNull(sharedProject.hiddenAt),
        isNotNull(sharedProject.removedAt),
        inArray(
          sharedProject.id,
          db
            .select({ id: shareReport.shareId })
            .from(shareReport)
            .where(isNull(shareReport.resolvedAt)),
        ),
      ),
    );
  const sorted = shares
    .map((share) => {
      const reports = waiting.get(share.id) ?? [];
      const { weight } = weighReports(reports.map(weighed), { views: share.views, now });
      const rank = share.removedAt ? 2 : share.hiddenAt ? 0 : 1;
      return { share, reports, weight, rank };
    })
    .toSorted(
      (a, b) =>
        a.rank - b.rank ||
        b.weight - a.weight ||
        (b.share.removedAt?.getTime() ?? 0) - (a.share.removedAt?.getTime() ?? 0),
    )
    .slice(0, MOST_PROJECTS);
  const ids = sorted.map(({ share }) => share.id);
  const full = ids.length
    ? await db
        .select()
        .from(shareReport)
        .where(inArray(shareReport.shareId, ids))
        // Null sorts first, so the ones that wait come before the resolved ones.
        .orderBy(shareReport.resolvedAt, desc(shareReport.createdAt))
        .limit(MOST_REPORTS)
    : [];
  const shown = byShare(full);
  return Promise.all(
    sorted.map(async ({ share, reports, weight }) => {
      const counts: Record<string, number> = {};
      for (const { reason } of reports) counts[reason] = (counts[reason] ?? 0) + 1;
      return {
        id: share.id,
        // The site needs it to ban the owner.
        userId: share.userId,
        name: share.name,
        username: share.username,
        version: share.version,
        removed: share.removedAt ? (share.removedReason ?? "") : null,
        hidden: share.removedAt ? null : (share.hiddenAt?.getTime() ?? null),
        ended: endedByOwner(share),
        views: share.views,
        weight: Math.round(weight * 10) / 10,
        counts,
        pass: await makePass("staff", share.id),
        reports: (shown.get(share.id) ?? []).slice(0, MOST_SHOWN).map((r) => ({
          reason: r.reason,
          details: r.details,
          version: r.version,
          kept: r.kept,
          reporterId: r.reporterId,
          at: r.createdAt.getTime(),
          open: !r.resolvedAt,
          repeat: r.id.startsWith(REPEAT),
        })),
      };
    }),
  );
}

/** `/api/reports`: what people reported, and what staff do about it. Only for staff who may answer reports. */
export async function serveReports(request: Request): Promise<Response> {
  const info = await siteAccount(request).catch(() => undefined);
  if (!info) return fail("Couldn't reach the account server.", 503);
  if (!info.staff) return fail("Nothing here.", 404);

  if (request.method === "GET")
    return Response.json({ projects: await reportedProjects() }, { headers: NO_STORE });

  if (request.method !== "POST") return fail("Nothing here.", 405);
  if (fromElsewhere(request)) return fail("Not allowed from another site.", 403);
  const body = (await request.json().catch(() => null)) as {
    id?: unknown;
    action?: unknown;
    reason?: unknown;
    username?: unknown;
    newUsername?: unknown;
  } | null;
  if (body?.action === "username") return renameOwner(body);
  const id = typeof body?.id === "string" ? body.id : "";
  const [share] = await db.select().from(sharedProject).where(eq(sharedProject.id, id));
  if (!share) return fail("That project isn't shared anymore.", 404);
  const now = new Date();
  // Whatever staff do, it's shown again (or taken down), and the next report is news.
  const looked = { hiddenAt: null, alertedAt: null };
  if (body?.action === "remove")
    await db
      .update(sharedProject)
      .set({
        ...looked,
        removedAt: now,
        removedReason:
          typeof body.reason === "string" ? body.reason.trim().slice(0, SHARE_LIMITS.details) : "",
      })
      .where(eq(sharedProject.id, id));
  else if (body?.action === "restore")
    await db
      .update(sharedProject)
      .set({ ...looked, removedAt: null, removedReason: null })
      .where(eq(sharedProject.id, id));
  else if (body?.action === "dismiss") {
    if (endedByOwner(share)) {
      await endShare(share);
      return Response.json({ ok: true }, { headers: NO_STORE });
    }
    await db.update(sharedProject).set(looked).where(eq(sharedProject.id, id));
  } else return fail("Pick what to do.", 400);
  await db
    .update(shareReport)
    .set({ resolvedAt: now })
    .where(and(eq(shareReport.shareId, id), isNull(shareReport.resolvedAt)));
  // One that was taken down keeps what was reported, for if its maker asks why.
  if (body?.action !== "remove") await dropReported(id);
  return Response.json({ ok: true }, { headers: NO_STORE });
}
