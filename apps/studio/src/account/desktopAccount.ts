import { DOMAIN } from "@sprocket/course";
import { isDesktop } from "../desktop/platform.ts";
import { isDesktopOrigin } from "./desktopOrigins.ts";

// Desktop dev loads the dev server's pages, so it signs in there; the bundled app has no server
// of its own and talks to the hosted studio with a bearer token (ADR 0034).
export function accountServer(): string {
  if (typeof location === "undefined") return "";
  if (!isDesktopOrigin(location.origin)) return location.origin;
  return (import.meta.env.VITE_ACCOUNT_SERVER as string | undefined) ?? `https://studio.${DOMAIN}`;
}

let token: string | null = null;
let loaded: Promise<void> | undefined;

async function invoke<T>(command: string, args: Record<string, unknown>) {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<T>(command, args);
}

/** The session token from the system keychain, read once. */
export function desktopToken(): Promise<string | null> {
  if (!isDesktop()) return Promise.resolve(null);
  loaded ??= invoke<string | null>("account_token", { server: accountServer() }).then(
    (saved) => void (token = saved),
    () => {},
  );
  return loaded.then(() => token);
}

export async function saveDesktopToken(next: string | null) {
  token = next;
  loaded = Promise.resolve();
  await invoke("set_account_token", { server: accountServer(), token: next }).catch(() => {});
}

export async function authHeaders(): Promise<Record<string, string>> {
  const saved = await desktopToken();
  return saved ? { authorization: `Bearer ${saved}` } : {};
}
