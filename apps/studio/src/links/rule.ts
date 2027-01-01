import { linkTarget, type OutsideLinks } from "@sprocket/course";
import { createContext, useSyncExternalStore } from "react";
import type { AccountInfo } from "../account/client.ts";

/**
 * What links to other sites do here. waiting: the server hasn't answered yet. unknown: it couldn't.
 * exported: the project is on someone's own site, where Sprocket has no say.
 */
export type LinkRule = OutsideLinks | "waiting" | "unknown" | "exported";

export interface LinkRuleSource {
  get(): LinkRule;
  subscribe?: (changed: () => void) => () => void;
  /** Asks the server again. */
  retry?: () => Promise<void>;
}

// Until a page says who's looking, there are no links.
let source: LinkRuleSource = { get: () => "unknown" };

export const setLinkRule = (next: LinkRuleSource) => void (source = next);
export const linkRule = () => source.get();
export const retryLinkRule = async () => source.retry?.();

const never = () => () => {};

export function useLinkRule(): LinkRule {
  return useSyncExternalStore(source.subscribe ?? never, linkRule, () => "waiting");
}

/** An older site doesn't say, so only someone who isn't signed in is asked. */
export function ruleOfAccount(info: AccountInfo | null | undefined): LinkRule {
  if (info === undefined) return "waiting";
  if (info === null) return "unknown";
  return info.outsideLinks ?? (info.user ? "off" : "ask");
}

export const isOutsideLinks = (value: unknown): value is OutsideLinks =>
  value === "open" || value === "ask" || value === "off";

/** Set around links that Sprocket's team wrote, like a lesson's, which open for everyone. */
export const TeamLinks = createContext(false);

/** What pressing a link that isn't a real one does. */
export type LinkPress =
  | { kind: "ask"; url: string }
  | { kind: "off" | "unknown" | "address" }
  | { kind: "part"; name: string };

/** What a link becomes: a real one with an `href`, or a text that `press` handles. */
export type LinkPlan = { href: string; press?: undefined } | { href?: undefined; press: LinkPress };

export function planLink(address: string, rule: LinkRule, origin?: string): LinkPlan {
  const target = linkTarget(address, origin);
  if (target?.kind === "part") return { press: target };
  // Someone's own site can have links that are relative, or that write an email.
  if (rule === "exported") {
    // Browsers skip these when they read an address.
    const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(address.replace(/^[^!-~]+|[\t\n\r]/g, ""))?.[1];
    return !scheme || /^(https?|mailto|tel)$/i.test(scheme)
      ? { href: address }
      : { press: { kind: "address" } };
  }
  if (!target) return { press: { kind: "address" } };
  if (target.kind === "sprocket" || rule === "open") return { href: target.url.href };
  if (rule === "ask") return { press: { kind: "ask", url: target.url.href } };
  return { press: { kind: rule === "off" ? "off" : "unknown" } };
}
