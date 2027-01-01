// What a fork sets when it builds (ADR 0059). Everything else reads the name, logo, and addresses
// from here: `apps/studio/tests/brand.test.ts` fails on a Sprocket domain written anywhere else.

// Scripts run this without Vite, where there is no `env`.
const env: Partial<ImportMetaEnv> = import.meta.env ?? {};

export const PRODUCT = env.VITE_PRODUCT_NAME || "Sprocket";

/** The picture's address: a path every app serves, or a full URL. */
export const LOGO = env.VITE_LOGO_URL || "/favicon.svg";

/** The site is the bare domain; the studio, docs, and rooms server are subdomains. */
export const DOMAIN = env.VITE_DOMAIN || "sprocket.ethen.net";

const at = (configured: string | undefined, fallback: string) =>
  (configured || fallback).replace(/\/$/, "");

/** Where each app is in production, for a page that can't go by its own address. */
export const ORIGINS = {
  site: at(env.VITE_SITE_URL, `https://${DOMAIN}`),
  studio: at(env.VITE_STUDIO_URL, `https://studio.${DOMAIN}`),
  docs: at(env.VITE_DOCS_URL, `https://docs.${DOMAIN}`),
};
