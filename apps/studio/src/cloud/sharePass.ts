import { appsSecret } from "./appAccess.ts";

// Server only: a pass stands in for a sign-in where a request has no cookies, like the player's
// (ADR 0063) and a linked file's. It's signed, ends by itself, and is good for one thing.

const MINUTES = { staff: 60, visit: 60, reporter: 24 * 60 };
type PassFor = keyof typeof MINUTES;

const passKey = () =>
  crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(`share-pass:${appsSecret()}`),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
const passText = (use: PassFor, subject: string, until: number) =>
  new TextEncoder().encode(`${use}:${subject}:${until}`);

export async function makePass(use: PassFor, subject: string): Promise<string | null> {
  if (!appsSecret()) return null;
  const until = Date.now() + MINUTES[use] * 60 * 1000;
  const signed = await crypto.subtle.sign("HMAC", await passKey(), passText(use, subject, until));
  const hex = Array.from(new Uint8Array(signed), (b) => b.toString(16).padStart(2, "0")).join("");
  return `${until}-${hex}`;
}

async function works(use: PassFor, subject: string, given: string | null): Promise<boolean> {
  const [, until, hex] = given?.match(/^(\d{1,15})-([0-9a-f]{64})$/) ?? [];
  if (!until || !hex || !appsSecret() || Number(until) < Date.now()) return false;
  const signed = Uint8Array.from(hex.match(/../g)!, (pair) => parseInt(pair, 16));
  const text = passText(use, subject, Number(until));
  return crypto.subtle.verify("HMAC", await passKey(), signed, text);
}

/** Whether the request's address has a pass for this project. */
export const hasPass = (use: "staff" | "visit", request: Request, shareId: string) =>
  works(use, shareId, new URL(request.url).searchParams.get("pass"));

/** Who reports a project, as the site gave it to them: `<account>.<pass>`. */
export async function reporterPass(userId: string): Promise<string | null> {
  const pass = await makePass("reporter", userId);
  return pass && `${userId}.${pass}`;
}

export async function reporterIn(given: unknown): Promise<string | null> {
  if (typeof given !== "string" || given.length > 300) return null;
  const at = given.lastIndexOf(".");
  const userId = given.slice(0, at);
  return at > 0 && (await works("reporter", userId, given.slice(at + 1))) ? userId : null;
}
