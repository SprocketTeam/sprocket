import { env } from "void/env";
import type { Studio } from "./publicList.ts";

// Vite replaces it with true or false.
export const DEV = (import.meta as { env?: { DEV?: boolean } }).env?.DEV === true;

export const DOMAIN = "sprocket.ethen.net";

/** Where the studio is, and the secret that proves this is the rooms server. Nothing without one. */
export function studio(): Studio | undefined {
  const secret = env.MATCHES_SECRET ?? (DEV ? "development" : "");
  const url = env.STUDIO_URL ?? (DEV ? "http://localhost:3001" : `https://studio.${DOMAIN}`);
  return secret ? { url, secret } : undefined;
}
