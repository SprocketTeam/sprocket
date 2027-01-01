// Adds to `account/cloudflare.d.ts`.
declare module "cloudflare:workers" {
  export function waitUntil(work: Promise<unknown>): void;
}
