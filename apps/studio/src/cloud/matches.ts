import { env } from "cloudflare:workers";
import { MATCHES } from "@sprocket/course";
import { readServerFiles } from "@sprocket/multiplayer/match";
import type { ServerFile } from "@sprocket/multiplayer/serverFile";
import { storage } from "void/storage";
import type { Project } from "../project/model.ts";
import { toJson } from "../project/json.ts";
import { serverFiles } from "../project/model.ts";
import { bump } from "./budget.ts";

// Server only: what a match needs from a shared project (ADR 0067). The rooms server asks for a few
// minutes at a time, so a project that isn't shared anymore, or a spent month, ends its matches soon.

const scriptsKey = (userId: string, id: string) => `shares/${userId}/${id}.server.json`;

/** Keeps the shared version's server scripts by themselves, so a match doesn't open the whole file. */
export async function saveServerScripts(
  { userId, id, version }: { userId: string; id: string; version: number },
  project: Project | undefined,
) {
  let files: ServerFile[] = [];
  try {
    if (project) files = serverFiles(project);
  } catch {
    // Not a project we can read: it has no matches.
  }
  const json = toJson(files);
  const fine = files.length > 0 && !!readServerFiles(json);
  if (!fine) return deleteServerScripts({ userId, id });
  await storage.put(scriptsKey(userId, id), JSON.stringify({ version, files: json }), {
    httpMetadata: { contentType: "application/json" },
  });
}

export const deleteServerScripts = ({ userId, id }: { userId: string; id: string }) =>
  storage.delete(scriptsKey(userId, id));

const isOn = (value: unknown) => value === true || value === "true" || value === "1";

async function sameSecret(given: string, secret: string) {
  const digest = (text: string) =>
    crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)).then((d) => new Uint8Array(d));
  const [a, b] = await Promise.all([digest(given), digest(secret)]);
  return a.reduce((different, byte, i) => different | (byte ^ b[i]!), 0) === 0;
}

/** `POST /api/shared/<id>/match`, from the rooms server only. */
export async function serveLease(
  request: Request,
  share: { userId: string; id: string },
): Promise<Response> {
  const refuse = (error: string, status: number) =>
    Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
  const kept = env.MATCHES_SECRET;
  const secret = typeof kept === "string" && kept ? kept : import.meta.env.DEV ? "development" : "";
  const given = request.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  if (!secret || !(await sameSecret(given, secret))) return refuse("Nothing here.", 404);
  if (isOn(env.MATCHES_OFF)) return refuse("Matches are off.", 503);

  const now = new Date();
  const month = now.getUTCFullYear() * 12 + now.getUTCMonth();
  const hours = Number(env.MATCHES_HOURS) || MATCHES.hoursPerMonth;
  const leases = (hours * 60) / MATCHES.leaseMinutes;
  // One project can't use up everyone's.
  if ((await bump(`match:${share.id}`, month)) > leases * MATCHES.oneProject)
    return refuse("This project used up its matches this month.", 429);
  if ((await bump("match", month)) > leases)
    return refuse("This month's matches are used up.", 429);

  const object = await storage.get(scriptsKey(share.userId, share.id));
  if (!object) return refuse("This project has no server scripts.", 404);
  const scripts = JSON.parse(await object.text()) as { version: number; files: string };
  return Response.json(
    { ...scripts, minutes: MATCHES.leaseMinutes },
    { headers: { "Cache-Control": "no-store" } },
  );
}
