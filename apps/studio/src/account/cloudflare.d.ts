// Only `env` is used, so the studio's browser types don't take in all of Cloudflare's globals.
declare module "cloudflare:workers" {
  export const env: Record<string, unknown>;
}
