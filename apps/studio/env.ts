import { boolean, defineEnv, string, url } from "void/env";

export default defineEnv({
  // The account server (ADR 0034). Defaults to localhost:3000 in development and the bare domain in production.
  SITE_URL: url().optional(),
  // Turns off Sprocket Cloud uploads, downloads, and settings sync without a deploy.
  CLOUD_STORAGE_OFF: boolean().optional(),
  // Turns off sharing by link, and every shared project with it, without a deploy.
  SHARING_OFF: boolean().optional(),
  // "true" opens the courses in production. Until then only staff can start a lesson there.
  COURSES_OPEN: boolean().optional(),
  // Matches, which the rooms server runs (ADR 0067). The same secret goes on both; without it there are none.
  MATCHES_SECRET: string().optional(),
  MATCHES_OFF: boolean().optional(),
  // Hours of matches a month, for every project together, instead of 200.
  MATCHES_HOURS: string().optional(),
  // The same long random text here and in the site. Sign in with Sprocket is off without it (ADR 0065).
  APPS_SECRET: string().optional(),
  // The GitHub App behind Source Control's GitHub repos (ADR 0064). Without all four, nothing about it shows.
  GITHUB_APP_CLIENT_ID: string().optional(),
  GITHUB_APP_CLIENT_SECRET: string().optional(),
  // The app's name in its address, github.com/apps/<slug>.
  GITHUB_APP_SLUG: string().optional(),
  // Encrypts saved GitHub tokens: 32 random bytes in base64 (`openssl rand -base64 32`).
  GITHUB_APP_TOKEN_KEY: string().optional(),
});
