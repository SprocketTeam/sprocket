import { siteUrl } from "@sprocket/course";
import type { Extension } from "@sprocket/lang";
import { readBadge, type Badge } from "@sprocket/ui/lib/badges";
import { useEffect, useSyncExternalStore } from "react";
import { emit } from "../listeners.ts";
import type { Source } from "./installed.ts";

/** The account an extension comes from. Its `publisher` is only a name that its file says. */
export interface Publisher {
  username: string;
  /** Only for an adult who shows it on their profile. */
  name: string | null;
  badge: Badge | null;
}

const SPROCKET: Publisher = { username: "Sprocket", name: "Sprocket Team", badge: "team" };

const known = new Map<string, Publisher | null>();
const wanted = new Set<string>();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** Only a public address is sent: not one on this computer, or with something private in it. */
export function publicAddress(url: string | undefined): string | undefined {
  if (!url || !URL.canParse(url)) return undefined;
  const { protocol, hostname, username, password, search, hash } = new URL(url);
  const local = !hostname.includes(".") || /^[\d.]+$|\.(localhost|local|internal)$/.test(hostname);
  return protocol === "https:" && !local && !username && !password && !search && !hash
    ? url
    : undefined;
}

export function readPublishers(answer: unknown): Map<string, Publisher> {
  const found = new Map<string, Publisher>();
  if (!answer || typeof answer !== "object") return found;
  for (const [url, value] of Object.entries(answer)) {
    const { username, name, badge } = (value ?? {}) as Record<string, unknown>;
    if (typeof username === "string")
      found.set(url, {
        username,
        name: typeof name === "string" && name ? name : null,
        badge: readBadge(badge),
      });
  }
  return found;
}

/** Every address asked for in one render goes in one request. */
function ask(url: string) {
  if (known.has(url) || wanted.has(url)) return;
  if (!wanted.size) queueMicrotask(() => void load());
  wanted.add(url);
}

async function load() {
  const urls = [...wanted];
  const query = new URLSearchParams(urls.map((url) => ["url", url]));
  try {
    const response = await fetch(`${siteUrl()}/api/publishers?${query}`, { credentials: "omit" });
    if (!response.ok) return;
    const found = readPublishers(await response.json());
    for (const url of urls) known.set(url, found.get(url) ?? null);
    emit(listeners);
  } catch {
    // Offline: the name shows, and the next page asks again.
  } finally {
    for (const url of urls) wanted.delete(url);
  }
}

export function usePublisher(
  extension: Extension,
  source?: Pick<Source, "url">,
): Publisher | undefined {
  const url = extension.builtIn ? undefined : publicAddress(source?.url);
  useEffect(() => {
    if (url) ask(url);
  }, [url]);
  const found = useSyncExternalStore(
    subscribe,
    () => url && known.get(url),
    () => undefined,
  );
  return extension.builtIn && extension.publisher === "Sprocket Team"
    ? SPROCKET
    : found || undefined;
}
