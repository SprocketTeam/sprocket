import { docsUrl, studioUrl } from "@sprocket/course";

/** Why someone was asked to sign in, from `for` in the address. The studio sends it. */
const REASONS: Record<string, string> = {
  save: "save your project",
  share: "share your project",
};

const PAGES: [path: RegExp, name: string][] = [
  [/^\/dashboard\/account/, "your account"],
  [/^\/dashboard\/cloud/, "Sprocket Cloud"],
  [/^\/dashboard\/teams/, "your teams"],
  [/^\/dashboard/, "your dashboard"],
  [/^\/invite\//, "your invitation"],
  [/^\/projects\//, "the project"],
  [/^\/@/, "the profile"],
];

/** What comes after "Sign in to": every way here says the same, on the web and from the desktop app. */
export function signInTo(
  asked: { reason: string | null; desktop: boolean; app: string | null; next: string },
  origin: string,
): string {
  const reason = Object.hasOwn(REASONS, asked.reason ?? "") && REASONS[asked.reason!];
  if (reason) return reason;
  if (asked.desktop) return "continue to the Sprocket app";
  if (asked.app) return `continue to ${asked.app}`;
  const url = new URL(asked.next, origin);
  if (url.origin === new URL(studioUrl(origin)).origin)
    return `continue to ${url.pathname.startsWith("/academy") ? "Academy" : "Studio"}`;
  if (url.origin === new URL(docsUrl(origin)).origin) return "continue to Docs";
  const page = PAGES.find(([path]) => path.test(url.pathname));
  return `continue to ${page?.[1] ?? "Sprocket"}`;
}
