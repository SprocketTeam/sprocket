import { env, waitUntil } from "cloudflare:workers";
import {
  DOMAIN,
  licenseOf,
  MOST_TAGLINE,
  planOf,
  PUBLIC_NUMBER,
  readAudience,
  readLicense,
  readShareAccess,
  SHARE_ID,
  SHARE_LIMITS,
  SHARE_VIEW_HEADER,
  type ListedProject,
  type ShareAccess,
  type ShareAudience,
  type ShareForSite,
} from "@sprocket/course";
import { cleanLine, publicTextProblem } from "@sprocket/safety/text";
import { and, db, desc, eq, inArray, isNull, sql } from "void/db";
import { storage } from "void/storage";
import { publicProject, sharedProject } from "../../db/schema.ts";
import { siteAccount } from "../account/session.ts";
import { forgetAccount } from "../account/forget.ts";
import { serveChildData } from "../account/childData.ts";
import { appsSecret } from "./appAccess.ts";
import { readOrigin } from "./origin.ts";
import { readUpload } from "./freeChat.ts";
import { sharedTextProblem } from "./sharedText.ts";
import { CLOUD_FULL, CLOUD_OFF, cloudOff, fitsBudget, spend } from "./budget.ts";
import {
  checkName,
  dropNameCheck,
  namesFor,
  nameState,
  serveNameReview,
  taglinesFor,
} from "./nameCheck.ts";
import { deleteServerScripts, saveServerScripts, serveLease } from "./matches.ts";
import { serveSharingBan, serveSharingPause, sharingBanned } from "./sharingBans.ts";
import { playersFile } from "./playersFile.ts";
import { overLimit, rowOf, UPLOAD_LIMITS } from "./projects.ts";
import { servePublicRooms } from "./publicRooms.ts";
import { servePicked } from "./picked.ts";
import { remindStaff, report } from "./reports.ts";
import { fits, itFits, MB, whyFull } from "./room.ts";
import { hasPass, makePass, reporterPass } from "./sharePass.ts";
import { keepPrevious, reportedKey } from "./shareVersions.ts";
import {
  ENDED,
  endedByOwner,
  endShare,
  endShares,
  fail,
  fromElsewhere,
  keyFor,
  MOST_ENDED,
  NO_STORE,
  numberFor,
  OPEN,
  type Share,
} from "./shareStore.ts";
import { LEFT, PROJECT_ID, teamOf } from "./spaces.ts";
import { serveTeamForSite } from "./teams.ts";
import { countView, dailyViews, viewsOf } from "./views.ts";
import { countsToday, visitorOver } from "./visitors.ts";

export { serveReports } from "./reports.ts";

// Server only: projects shared by link (ADR 0066). The owner's part is under Sprocket Cloud
// (`/api/x/sprocket.cloud/shares/<project>`); visitors use `/api/shared/<id>`, open to anyone.

/** What an upload's address says that isn't a switch. */
const OF_PROJECT = new Set([
  "name",
  "audience",
  "created",
  "template",
  "remixOf",
  "team",
  "tagline",
  "license",
]);

function newShareId(): string {
  const letters = "23456789abcdefghijkmnpqrstuvwxyz";
  return Array.from(crypto.getRandomValues(new Uint8Array(20)), (b) => letters[b % 32]).join("");
}

export function sharingOff(): boolean {
  const off = env.SHARING_OFF;
  return cloudOff() || off === true || off === "true" || off === "1";
}

const accessOf = ({ blocks, copies, embeds }: ShareAccess): ShareAccess => ({
  blocks,
  copies,
  embeds,
});

const audienceOf = (share: Pick<Share, "audience">): ShareAudience => readAudience(share.audience);

/** Another site can't tell who is signed in to Sprocket. */
const embeddable = (share: Pick<Share, "audience" | "embeds">) =>
  share.embeds && audienceOf(share) !== "members";
const visitorAccess = (share: Share): ShareAccess => ({
  ...accessOf(share),
  embeds: embeddable(share),
});

const ownerView = async (share: Share) => ({
  id: share.id,
  name: share.name,
  version: share.version,
  updatedAt: share.updatedAt.getTime(),
  audience: audienceOf(share),
  ...(audienceOf(share) === "public" && { number: await numberFor(share.id) }),
  access: accessOf(share),
  listed: share.listed,
  comments: share.comments,
  tagline: share.tagline,
  license: licenseOf(share.license).id,
  ...nameState(share),
  ...(share.removedAt && { removed: share.removedReason ?? "" }),
  ...(share.hiddenAt && !share.removedAt && { hidden: true }),
});

async function shareOf(userId: string, projectId: string): Promise<Share | undefined> {
  const [row] = await db
    .select()
    .from(sharedProject)
    .where(and(eq(sharedProject.userId, userId), eq(sharedProject.projectId, projectId)));
  return row;
}

/** Ends the link. A hidden project stays for staff until they look, or stopping would undo its reports. */
async function endOwnShare(share: Share) {
  if (!share.hiddenAt) return endShare(share);
  await db
    .update(sharedProject)
    .set({ removedReason: ENDED, listed: false })
    .where(and(eq(sharedProject.id, share.id), isNull(sharedProject.removedAt)));
}

/** Deleting a cloud project stops sharing it. One that was taken down keeps its row, so it can't come back. */
export async function stopSharing(userId: string, projectId: string) {
  const share = await shareOf(userId, projectId);
  if (share && !share.removedAt && !share.teamId) await endOwnShare(share);
}

/** The same for a team's project, whoever shared it, or for what one person shared from a team. */
export async function stopTeamSharing(
  teamId: string,
  { projectId, userId }: { projectId?: string; userId?: string } = {},
) {
  const shares = await db
    .select()
    .from(sharedProject)
    .where(
      and(
        eq(sharedProject.teamId, teamId),
        isNull(sharedProject.removedAt),
        projectId === undefined ? undefined : eq(sharedProject.projectId, projectId),
        userId === undefined ? undefined : eq(sharedProject.userId, userId),
      ),
    );
  for (const share of shares) await endOwnShare(share);
}

/** What someone shares, and each one's file, for downloading everything. */
export async function sharesOf(userId: string) {
  const rows = await db.select().from(sharedProject).where(eq(sharedProject.userId, userId));
  const days = await dailyViews(rows.map(({ id }) => id));
  return Promise.all(
    rows.map(async (share) => ({
      ...(await ownerView(share)),
      size: share.size,
      views: share.views,
      viewsByDay: days.get(share.id) ?? {},
      copiesMade: share.copied,
    })),
  );
}
export const shareFile = (userId: string, id: string) => storage.get(keyFor(userId, id));

/** Deleting an account takes what it shared with it. */
export async function deleteShares(userId: string) {
  const rows = await db.select().from(sharedProject).where(eq(sharedProject.userId, userId));
  if (rows.length) await endShares(rows);
}

/** A teen's projects have no comments (ADR 0090). Missing from an older site. */
const mayHaveComments = (info: object) => !("comments" in info && info.comments === false);

function nameProblem(name: string): string | undefined {
  const problem = publicTextProblem(name, "The project's name", DOMAIN);
  return problem && `${problem} Rename the project, then try again.`;
}

const readTagline = (asked: string) => cleanLine(asked).slice(0, MOST_TAGLINE).trim();
const taglineProblem = (tagline: string) =>
  publicTextProblem(tagline, "The project's tagline", DOMAIN);

/** The owner's part: GET says how a project is shared, POST shares or updates it, or changes its access when it sends JSON, DELETE stops. */
export async function serveOwnShare(request: Request, projectId: string): Promise<Response> {
  if (!PROJECT_ID.test(projectId)) return fail("That isn't a project.", 404);
  if (request.method !== "GET" && fromElsewhere(request))
    return fail("Not allowed from another site.", 403);
  const info = await siteAccount(request).catch(() => undefined);
  if (!info) return fail("Couldn't reach the account server.", 503);
  if (!info.user) return fail("Sign in to share a project.", 401);
  const userId = info.user.id;
  const share = await shareOf(userId, projectId);
  const allowed = info.sharing !== false && !sharingOff();
  const blocked = info.sharing === false ? (info.sharingBlocked ?? "account") : undefined;

  if (share) await remindStaff(share);

  if (request.method === "GET")
    return Response.json(
      {
        share: share && !endedByOwner(share) ? await ownerView(await checkName(share)) : null,
        allowed,
        blocked,
        until: info.sharingUntil,
        comments: mayHaveComments(info),
      },
      { headers: NO_STORE },
    );

  if (request.method === "DELETE") {
    if (share?.removedAt) return fail("Sprocket took this project down.", 403);
    if (share) await endOwnShare(share);
    return Response.json({ share: null }, { headers: NO_STORE });
  }
  if (request.method !== "POST") return fail("Nothing here.", 405);

  if (sharingOff()) return fail("Sharing isn't available right now. Try again later.", 503);
  if (blocked)
    return fail(
      blocked === "email"
        ? "Verify your email in Account first."
        : blocked === "ban"
          ? "You can't share projects right now. Your Account page says why."
          : "Your account can't share projects.",
      403,
    );
  if (share?.removedAt)
    return fail("Sprocket took this project down, so it can't be shared again.", 403);
  if (request.headers.get("content-type")?.startsWith("application/json")) {
    if (!share || endedByOwner(share)) return fail("This project isn't shared.", 404);
    if (await overLimit(`share-access:${userId}`, SHARE_LIMITS.accessPerHour))
      return fail("Too many changes. Try again in a while.", 429);
    const asked = (await request.json().catch(() => null)) as {
      audience?: unknown;
      listed?: unknown;
      comments?: unknown;
      tagline?: unknown;
      license?: unknown;
    } | null;
    const listed = typeof asked?.listed === "boolean" ? asked.listed : share.listed;
    const comments = typeof asked?.comments === "boolean" ? asked.comments : share.comments;
    const audience = readAudience(asked?.audience, audienceOf(share));
    const problem = audience === "public" && audience !== share.audience && nameProblem(share.name);
    if (problem) return fail(problem, 400);
    const tagline = typeof asked?.tagline === "string" ? readTagline(asked.tagline) : undefined;
    const wrong = tagline && taglineProblem(tagline);
    if (wrong) return fail(wrong, 400);
    const next = {
      ...readShareAccess(asked, accessOf(share)),
      audience,
      listed,
      comments,
      license: readLicense(asked?.license, licenseOf(share.license).id),
      ...(tagline !== undefined && taglinesFor(tagline, share)),
    };
    await db.update(sharedProject).set(next).where(eq(sharedProject.id, share.id));
    const saved = { ...share, ...next };
    await dropNameCheck(share, saved);
    return Response.json({ share: await ownerView(await checkName(saved)) }, { headers: NO_STORE });
  }
  if (!info.user.username) return fail("Pick a username in Account first.", 403);
  if (await overLimit(`share:${userId}`, SHARE_LIMITS.perHour))
    return fail("Too many updates. Try again in a while.", 429);
  if (Number(request.headers.get("content-length") ?? 0) > UPLOAD_LIMITS.bytes)
    return fail("That project is too big to share.", 413);
  const params = new URL(request.url).searchParams;
  const name = cleanLine(params.get("name") ?? "").slice(0, UPLOAD_LIMITS.name) || "Untitled";
  const problem = nameProblem(name);
  if (problem) return fail(problem, 400);
  const askedTagline = params.get("tagline");
  const tagline = askedTagline === null ? undefined : readTagline(askedTagline);
  const wrong = tagline && taglineProblem(tagline);
  if (wrong) return fail(wrong, 400);
  const bytes = await request.arrayBuffer();
  if (!bytes.byteLength) return fail("Send the project file.", 400);
  if (bytes.byteLength > UPLOAD_LIMITS.bytes) return fail("That project is too big to share.", 413);
  const { project, problem: chatProblem, chat } = readUpload(bytes);
  if (chatProblem)
    return Response.json({ error: chatProblem, chat }, { status: 400, headers: NO_STORE });
  const rude = sharedTextProblem(bytes);
  if (rude)
    return Response.json(
      { error: `${rude.name} has a word that isn't allowed in shared projects.`, rude },
      { status: 400, headers: NO_STORE },
    );
  // Only so that deleting the project in the team ends this link too. It uses this person's storage.
  const teamId = params.get("team");
  if (teamId !== null) {
    const team = await teamOf(userId, teamId);
    if (team === undefined) return fail("Couldn't reach the account server.", 503);
    if (!team) return fail(LEFT, 403);
    if (team.organization)
      return fail("Projects in an organization's team can't be shared outside it.", 403);
    if (!(await rowOf(team, projectId)))
      return fail("This project isn't in the team anymore.", 404);
  }
  const plan = planOf(info.plan);
  const own = { storage: { userId, bytes: plan.limits.storageMb * MB }, team: null };
  const room = [own, bytes.byteLength, { share: projectId }] as const;
  const full = async () => fail(await whyFull(own, plan.name, userId), 403);
  if (!(await itFits(...room))) return full();
  if (!(await fitsBudget({ share: { userId, id: projectId } }, bytes.byteLength)))
    return fail(CLOUD_FULL, 507);
  if (!(await spend("write"))) return fail(CLOUD_OFF, 503);

  const asked = Object.fromEntries(
    [...params].flatMap(([key, value]) => (OF_PROJECT.has(key) ? [] : [[key, value === "true"]])),
  );
  const now = new Date();
  // Never `views` or `hiddenAt`: a new version doesn't undo what reports did.
  const next = {
    id: share?.id ?? newShareId(),
    userId,
    projectId,
    ...namesFor(name, share),
    ...(tagline !== undefined && taglinesFor(tagline, share)),
    license: readLicense(params.get("license"), licenseOf(share?.license).id),
    username: info.user.username,
    size: bytes.byteLength,
    version: (share?.version ?? 0) + 1,
    ...readShareAccess(asked, share && accessOf(share)),
    audience: readAudience(params.get("audience"), share && audienceOf(share)),
    listed: asked.listed ?? share?.listed ?? false,
    comments: asked.comments ?? share?.comments ?? true,
    ...readOrigin(params, now.getTime()),
    createdAt: share?.createdAt ?? now,
    updatedAt: now,
    removedAt: null,
    removedReason: null,
    teamId,
  };
  // The size goes in first, so two uploads at once can't both take the last room.
  const size = (to: number) =>
    db.update(sharedProject).set({ size: to }).where(eq(sharedProject.id, next.id));
  if (share) {
    const taken = await db
      .update(sharedProject)
      .set({ size: next.size })
      .where(and(eq(sharedProject.id, share.id), fits(...room)))
      .returning({ id: sharedProject.id });
    if (!taken.length) return full();
  } else {
    await db.insert(sharedProject).values(next);
    if (!(await itFits(own, 0))) {
      await db.delete(sharedProject).where(eq(sharedProject.id, next.id));
      return full();
    }
  }
  try {
    if (share) await keepPrevious(share);
    await storage.put(keyFor(userId, next.id), bytes, {
      httpMetadata: { contentType: "application/octet-stream" },
    });
    await saveServerScripts(next, project);
  } catch (error) {
    if (share) await size(share.size);
    else await endShare(next);
    throw error;
  }
  let saved: Share | undefined;
  if (share) {
    // Sprocket may have taken it down while it uploaded.
    [saved] = await db
      .update(sharedProject)
      .set(next)
      .where(and(eq(sharedProject.id, share.id), isNull(sharedProject.removedAt)))
      .returning();
    if (!saved) {
      await storage.delete(keyFor(userId, next.id));
      await deleteServerScripts(next);
      return fail("Sprocket took this project down, so it can't be shared again.", 403);
    }
  } else saved = await shareOf(userId, projectId);
  if (share && saved) await dropNameCheck(share, saved);
  const shown = saved && (await ownerView(await checkName(saved)));
  return Response.json({ share: shown ?? null }, { headers: NO_STORE });
}

/** Whether other sites may show a shared project. One that isn't there shows only its error. */
export async function embedsAllowed(id: string): Promise<boolean> {
  if (!SHARE_ID.test(id)) return true;
  const [share] = await db
    .select({ embeds: sharedProject.embeds, audience: sharedProject.audience })
    .from(sharedProject)
    .where(eq(sharedProject.id, id));
  return share ? embeddable(share) : true;
}

/**
 * Why this request can't have the file, if it can't. The player always gets it, because it runs the
 * project in the visitor's browser: its page has no origin (ADR 0063), so its requests say "null".
 * That stops links and the studio, not someone who writes a request of their own.
 */
function fileRefusal(request: Request, share: Share): string | null {
  if (share.copies || request.headers.get("origin") === "null") return null;
  if (request.headers.has(SHARE_VIEW_HEADER))
    return share.blocks ? null : "The person who shared this project doesn't show its blocks.";
  return "The person who shared this project doesn't allow copies.";
}

/** Counts someone who makes a copy. The player and the preview get the file without making one. */
async function countCopy(request: Request, share: Share) {
  if (!(await countsToday(request, `copy:${share.id}`))) return;
  await db
    .update(sharedProject)
    .set({ copied: sql`${sharedProject.copied} + 1` })
    .where(eq(sharedProject.id, share.id));
}

/** Whether the site's server is asking. A secret of a different length tells nothing worth hiding. */
function fromSite(request: Request): boolean {
  const secret = appsSecret();
  const given = request.headers.get("x-sprocket-apps-secret") ?? "";
  if (!secret || given.length !== secret.length) return false;
  let different = 0;
  for (let i = 0; i < secret.length; i++) different |= secret.charCodeAt(i) ^ given.charCodeAt(i);
  return different === 0;
}

const MOST_LISTED = 60;

async function listedBy(userId: string): Promise<ListedProject[]> {
  if (sharingOff() || (await sharingBanned(userId))) return [];
  const rows = await db
    .select({
      id: sharedProject.id,
      number: publicProject.number,
      name: sharedProject.name,
      updatedAt: sharedProject.updatedAt,
    })
    .from(sharedProject)
    .innerJoin(publicProject, eq(publicProject.shareId, sharedProject.id))
    .where(
      and(
        eq(sharedProject.userId, userId),
        eq(sharedProject.audience, "public"),
        eq(sharedProject.listed, true),
        isNull(sharedProject.removedAt),
        isNull(sharedProject.hiddenAt),
      ),
    )
    .orderBy(desc(sharedProject.updatedAt))
    .limit(MOST_LISTED);
  return rows.map((row) => ({ ...row, updatedAt: row.updatedAt.getTime() }));
}

const answer = (body: object) => Response.json(body, { headers: NO_STORE });
const nothing = () => fail("Nothing here.", 404);
const bodyOf = async (request: Request) =>
  (await request.json().catch(() => null)) as Record<string, unknown> | null;

/** After someone changed their username. */
async function serveUsername(request: Request): Promise<Response> {
  if (request.method !== "POST") return nothing();
  const body = await bodyOf(request);
  if (typeof body?.userId !== "string" || typeof body.username !== "string" || !body.username)
    return fail("Send a user and a username.", 400);
  await db
    .update(sharedProject)
    .set({ username: body.username })
    .where(eq(sharedProject.userId, body.userId));
  return answer({ ok: true });
}

const isOpen = async (share: Share) =>
  !share.removedAt && !share.hiddenAt && !sharingOff() && !(await sharingBanned(share.userId));

/** Whose project it is and whether it has comments, only while visitors can open it. */
async function serveShareForSite(id: string): Promise<Response> {
  const [share] = await db.select().from(sharedProject).where(eq(sharedProject.id, id));
  if (!share || !(await isOpen(share))) return nothing();
  return answer({ userId: share.userId, comments: share.comments } satisfies ShareForSite);
}

/** Which of these shares ended for good. One that is hidden or was taken down didn't. */
async function serveEnded(request: Request): Promise<Response> {
  const ids = request.method === "POST" ? (await bodyOf(request))?.ids : null;
  if (!Array.isArray(ids) || ids.length > MOST_ENDED || !ids.every((id) => typeof id === "string"))
    return fail("Send some shares.", 400);
  const rows = ids.length
    ? await db
        .select({ id: sharedProject.id })
        .from(sharedProject)
        .where(inArray(sharedProject.id, ids))
    : [];
  const there = new Set(rows.map(({ id }) => id));
  return answer({ ended: ids.filter((id) => !there.has(id)) });
}

/** Who is looking: the site's server says so itself, and the studio's own pages have a cookie. */
async function viewerOf(request: Request): Promise<string | null> {
  if (fromSite(request)) return request.headers.get("x-sprocket-user");
  if (!request.headers.has("cookie") && !request.headers.has("authorization")) return null;
  return (await siteAccount(request).catch(() => null))?.user?.id ?? null;
}

const SIGN_IN = "Sign in to Sprocket to open this project.";

type SiteAnswer = (request: Request, ...parts: string[]) => Response | Promise<Response>;

/** What only the site's server can ask, under `/api/shared/<name>/`, with how many parts can follow. */
const SITE_ONLY = new Map<string, { parts: number; serve: SiteAnswer }>([
  ["name", { parts: 0, serve: serveNameReview }],
  [
    "listed",
    {
      parts: 1,
      serve: async (request, userId) =>
        request.method === "GET" && userId
          ? answer({ projects: await listedBy(userId) })
          : nothing(),
    },
  ],
  ["username", { parts: 0, serve: serveUsername }],
  ["ban", { parts: 1, serve: (request, userId = "") => serveSharingBan(request, userId) }],
  ["pause", { parts: 1, serve: (request, userId = "") => serveSharingPause(request, userId) }],
  ["child", { parts: 2, serve: (request, part = "", id) => serveChildData(request, part, id) }],
  ["share", { parts: 1, serve: (_, id = "") => serveShareForSite(id) }],
  ["picked", { parts: 0, serve: (request) => servePicked(request, sharingOff()) }],
  [
    "account",
    {
      parts: 1,
      // One that its owner asked to delete when they stop using it (ADR 0092).
      serve: async (request, userId) => {
        if (request.method !== "DELETE" || !userId) return nothing();
        await forgetAccount(userId);
        return answer({ ok: true });
      },
    },
  ],
  ["ended", { parts: 0, serve: serveEnded }],
  [
    "views",
    {
      parts: 1,
      serve: async (request, userId) =>
        request.method === "GET" && userId
          ? answer({
              projects: await viewsOf(
                userId,
                Number(new URL(request.url).searchParams.get("from")) || 0,
              ),
            })
          : nothing(),
    },
  ],
  ["team", { parts: 1, serve: (request, teamId = "") => serveTeamForSite(request, teamId) }],
]);

async function serveSite(request: Request, name: string, parts: string[]): Promise<Response> {
  const asked = SITE_ONLY.get(name);
  return asked && parts.length <= asked.parts ? asked.serve(request, ...parts) : nothing();
}

/** `/api/shared/<id>`, and its `/file`, `/report`, and `/match` (for the rooms server). */
export async function serveShared(request: Request, path: string): Promise<Response> {
  if (request.method === "OPTIONS")
    return new Response(null, {
      status: 204,
      headers: {
        ...OPEN,
        "Access-Control-Allow-Methods": "GET, POST",
        "Access-Control-Allow-Headers": "content-type",
      },
    });
  const [id = "", part = "", ...rest] = path.split("/");
  if (SITE_ONLY.has(id) && fromSite(request))
    return serveSite(request, id, path.split("/").slice(1));
  if (PUBLIC_NUMBER.test(id) && part === "" && request.method === "GET") {
    const [found] = await db
      .select({ id: sharedProject.id })
      .from(publicProject)
      .innerJoin(sharedProject, eq(sharedProject.id, publicProject.shareId))
      .where(and(eq(publicProject.number, Number(id)), eq(sharedProject.audience, "public")));
    if (found) return serveShared(request, found.id);
  }
  const gone = () => fail("This project isn't shared anymore.", 404, OPEN);
  if (!SHARE_ID.test(id) || rest.length) return gone();
  const [share] = await db.select().from(sharedProject).where(eq(sharedProject.id, id));
  if (!share) return gone();
  const pass = part === "file" && request.method === "GET" && (await hasPass("staff", request, id));
  if (share.hiddenAt && !pass) await remindStaff(share);
  if (!pass && !(await isOpen(share))) return gone();

  if (part === "" && request.method === "GET") {
    const audience = audienceOf(share);
    // Only the site shows a page with Report, and only this audience has to be signed in.
    const viewer = audience === "members" || fromSite(request) ? await viewerOf(request) : null;
    if (audience === "members" && !viewer) return fail(SIGN_IN, 401, OPEN);
    return Response.json(
      {
        id: share.id,
        name: share.name,
        username: share.username,
        tagline: share.tagline,
        license: licenseOf(share.license).id,
        version: share.version,
        updatedAt: share.updatedAt.getTime(),
        access: visitorAccess(share),
        audience,
        views: share.views,
        // The site tells the player, so owners don't count as visitors of their own project.
        ...(viewer === share.userId && { own: true }),
        ...(audience === "public" && { number: await numberFor(share.id) }),
        ...(audience === "members" && { pass: await makePass("visit", share.id) }),
        ...(viewer && { reporter: await reporterPass(viewer) }),
      },
      { headers: OPEN },
    );
  }

  if (part === "file" && request.method === "GET") {
    if (!pass && share.audience === "members" && !(await hasPass("visit", request, id)))
      return fail(SIGN_IN, 401, OPEN);
    const refusal = pass ? null : fileRefusal(request, share);
    if (refusal) return fail(refusal, 403, OPEN);
    if (await visitorOver(request, "file", SHARE_LIMITS.opensPerHour))
      return fail("Too many requests. Try again in a while.", 429, OPEN);
    if (!(await spend("read"))) return fail(CLOUD_OFF, 503, OPEN);
    const version = Number(new URL(request.url).searchParams.get("version"));
    // Staff can open the version that a report is about.
    const object = await storage.get(
      pass && version && version !== share.version
        ? reportedKey(share.id, version)
        : keyFor(share.userId, share.id),
    );
    if (!object) return gone();
    let body: BodyInit = object.body;
    if (!pass && !share.blocks) {
      const parts = playersFile(await new Response(object.body).arrayBuffer());
      if (!parts) return fail("This project's file is damaged.", 422, OPEN);
      body = new ReadableStream<Uint8Array<ArrayBuffer>>({
        start(stream) {
          for (const part of parts) stream.enqueue(part);
          stream.close();
        },
      });
    }
    const own = new URL(request.url).searchParams.has("own");
    const count =
      request.headers.get("origin") === "null"
        ? own
          ? null
          : countView
        : request.headers.has(SHARE_VIEW_HEADER)
          ? null
          : countCopy;
    if (!pass && count)
      waitUntil(
        count(request, share).catch((error: unknown) =>
          console.error("Couldn't count a visit.", error),
        ),
      );
    return new Response(body, {
      headers: {
        ...OPEN,
        "Content-Type": "application/octet-stream",
        "Content-Disposition": "attachment",
        "X-Content-Type-Options": "nosniff",
        "X-Share-Version": String(share.version),
        "Access-Control-Expose-Headers": "X-Share-Version",
      },
    });
  }

  if (part === "rooms") return servePublicRooms(request, share);
  if (part === "match" && request.method === "POST") return serveLease(request, share);
  if (part === "report" && request.method === "POST") return report(request, share);
  return fail("Nothing here.", 404, OPEN);
}
