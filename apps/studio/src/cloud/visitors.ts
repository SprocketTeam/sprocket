import { and, db, like, lt } from "void/db";
import { rateLimit } from "../../db/schema.ts";
import { appsSecret } from "./appAccess.ts";
import { bump } from "./budget.ts";
import { SEEN } from "./seen.ts";

// Server only: counting visitors of shared projects without keeping who they are (ADR 0066).

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/**
 * An IPv4 address, or the start of an IPv6 one. A home gets more IPv6 addresses than anyone can
 * count, so one person could be a new visitor every time.
 */
export function networkOf(address: string, groups: number): string {
  if (!address.includes(":")) return address;
  if (address.includes(".")) return address.slice(address.lastIndexOf(":") + 1);
  const [head, tail] = address.split("::");
  const parts = (text: string | undefined) => (text ? text.split(":") : []);
  const [start, end] = [parts(head), parts(tail)];
  const zeros = Math.max(0, 8 - start.length - end.length);
  return [...start, ...Array<string>(zeros).fill("0"), ...end]
    .slice(0, groups)
    .map((part) => (parseInt(part, 16) || 0).toString(16))
    .join(":");
}

/**
 * Counts a visitor without keeping their address: only a hash that changes every day. It's keyed,
 * because there are few enough addresses to try them all.
 */
async function visitorHash(request: Request, what: string, groups: number, day: number) {
  const address = networkOf(request.headers.get("cf-connecting-ip") ?? "local", groups);
  const text = (value: string) => new TextEncoder().encode(value);
  const key = await crypto.subtle.importKey(
    "raw",
    text(`visitor:${appsSecret() ?? ""}`),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const digest = await crypto.subtle.sign("HMAC", key, text(`${day}:${what}:${address}`));
  return Array.from(new Uint8Array(digest).slice(0, 12), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

const visitorKey = async (request: Request, what: string, groups: number) =>
  `visitor:${await visitorHash(request, what, groups, Math.floor(Date.now() / DAY))}`;

/** A visitor's day starts with the daily job, which deletes every mark, so none is older than a day. */
const JOB = (9 * 60 + 17) * 60 * 1000;

/**
 * Whether to count this visitor, who counts once a day (ADR 0116). With `every`, only one in that
 * many is ever counted, always the same ones that day, and the others write nothing.
 */
export async function countsToday(request: Request, what: string, every = 1): Promise<boolean> {
  const now = Date.now();
  const hash = await visitorHash(request, what, 3, Math.floor((now - JOB) / DAY));
  if (parseInt(hash.slice(-8), 16) % every !== 0) return false;
  const added = await db
    .insert(rateLimit)
    .values({ key: `${SEEN}${hash}`, window: Math.floor(now / HOUR), count: 1 })
    .onConflictDoNothing()
    .returning({ key: rateLimit.key });
  return added.length > 0;
}

export async function visitorOver(request: Request, what: string, limit: number) {
  const window = Math.floor(Date.now() / HOUR);
  const total = await bump(await visitorKey(request, what, 4), window);
  // Yesterday's hashes never match again.
  if (Math.random() < 0.01)
    await db
      .delete(rateLimit)
      .where(and(like(rateLimit.key, "visitor:%"), lt(rateLimit.window, window - 24)));
  return total > limit;
}

/** Whether this visitor does this for the first time today. Later times write nothing. */
export async function firstToday(request: Request, what: string): Promise<boolean> {
  const added = await db
    .insert(rateLimit)
    .values({
      // Wider than for the limits above: two homes counted as one is better than one home as many.
      key: await visitorKey(request, `once:${what}`, 3),
      window: Math.floor(Date.now() / HOUR),
      count: 1,
    })
    .onConflictDoNothing()
    .returning({ key: rateLimit.key });
  return added.length > 0;
}
