import { and, db, eq } from "void/db";
import { sharedProject } from "../../db/schema.ts";
import { askSite } from "./askSite.ts";

// Server only: a shared project's name and tagline wait here until the site's check or staff allow
// them (ADR 0086).

/** What visitors see until a new share's first name is allowed. */
export const UNNAMED = "Shared project";
/** Kept in the waiting column after staff refuse, so the owner sees it. Text that waits is never empty. */
const REFUSED = "";

const NO_STORE = { "Cache-Control": "no-store" };
const CHECK = "/api/text-check";

type Share = typeof sharedProject.$inferSelect;
type Names = Pick<Share, "name" | "pendingName">;
type Taglines = Pick<Share, "tagline" | "pendingTagline">;

const TEXTS = {
  project: { shown: "name", waiting: "pendingName" },
  tagline: { shown: "tagline", waiting: "pendingTagline" },
} as const;
type Kind = keyof typeof TEXTS;
const KINDS = Object.keys(TEXTS) as Kind[];

/** The names to save when someone shares or updates a project as `wanted`. */
export function namesFor(wanted: string, share: Names | undefined): Names {
  if (wanted === share?.name) return { name: wanted, pendingName: null };
  return { name: share?.name ?? UNNAMED, pendingName: wanted };
}

/** The same for its tagline, which can be empty at once. */
export function taglinesFor(wanted: string, share: Taglines | undefined): Taglines {
  if (!wanted || wanted === share?.tagline) return { tagline: wanted, pendingTagline: null };
  return { tagline: share?.tagline ?? "", pendingTagline: wanted };
}

/** For the owner's view of a share. Visitors never get it. */
export const nameState = ({ pendingName, pendingTagline }: Names & Partial<Taglines>) => ({
  ...(pendingName && { waitingName: pendingName }),
  ...(pendingName === REFUSED && { nameRefused: true }),
  ...(pendingTagline && { waitingTagline: pendingTagline }),
  ...(pendingTagline === REFUSED && { taglineRefused: true }),
});

/** Changes the text that waits, unless the owner already picked another. */
async function answerText(kind: Kind, id: string, text: string, change: Partial<Share>) {
  const rows = await db
    .update(sharedProject)
    .set(change)
    .where(and(eq(sharedProject.id, id), eq(sharedProject[TEXTS[kind].waiting], text)))
    .returning({ id: sharedProject.id });
  return rows.length > 0;
}

const shownAs = (kind: Kind, text: string): Partial<Share> => ({
  [TEXTS[kind].shown]: text,
  [TEXTS[kind].waiting]: null,
});

/**
 * Asks the site about a name or tagline that waits, and returns the share with what it has after.
 * Safe to repeat: the site checks a text once, and one it never heard about gets there the next time.
 */
export async function checkName(share: Share): Promise<Share> {
  let now = share;
  for (const kind of KINDS) {
    const text = share[TEXTS[kind].waiting];
    if (!text) continue;
    const response = await askSite(CHECK, {
      kind,
      targetId: share.id,
      userId: share.userId,
      text,
    });
    const answer = response?.ok
      ? ((await response.json().catch(() => null)) as { status?: unknown } | null)
      : null;
    const change = shownAs(kind, text);
    if (answer?.status === "approved" && (await answerText(kind, share.id, text, change)))
      now = { ...now, ...change };
  }
  return now;
}

/** What waited on `before` and doesn't on `now`, or on a share that ended, isn't staff's to review anymore. */
export async function dropNameCheck(
  before: Pick<Share, "id" | "pendingName"> & Partial<Taglines>,
  now?: Names & Partial<Taglines>,
) {
  for (const kind of KINDS) {
    const { waiting } = TEXTS[kind];
    if (before[waiting] && !now?.[waiting]) await askSite(CHECK, { kind, targetId: before.id });
  }
}

/** `/api/shared/name`, only for the site's server: what staff said about a name or a tagline. */
export async function serveNameReview(request: Request): Promise<Response> {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const { id, text, approved, kind: asked = "project" } = body ?? {};
  const kind = KINDS.find((known) => known === asked);
  if (
    request.method !== "POST" ||
    !kind ||
    typeof id !== "string" ||
    typeof text !== "string" ||
    !text ||
    typeof approved !== "boolean"
  )
    return Response.json({ error: "Send a name." }, { status: 400, headers: NO_STORE });
  const answer = (status: "done" | "changed") => Response.json({ status }, { headers: NO_STORE });
  const { shown, waiting } = TEXTS[kind];
  const change = approved ? shownAs(kind, text) : { [waiting]: REFUSED };
  if (await answerText(kind, id, text, change)) return answer("done");
  // An earlier answer can have arrived without the site hearing back.
  const [now] = await db.select().from(sharedProject).where(eq(sharedProject.id, id));
  const already = approved ? now?.[shown] === text : now?.[waiting] === REFUSED;
  return answer(already ? "done" : "changed");
}
