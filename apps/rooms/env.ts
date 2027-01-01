import { boolean, defineEnv, string, url } from "void/env";

export default defineEnv({
  // Stops new connections without a deploy.
  ROOMS_OFF: boolean().optional(),
  // Stops matches, which run projects' server scripts (ADR 0067), and leaves rooms going.
  MATCHES_OFF: boolean().optional(),
  // Makes new public rooms private (ADR 0091). The lists empty within 25 minutes.
  PUBLIC_ROOMS_OFF: boolean().optional(),
  // The studio's MATCHES_SECRET. Without it, there are no matches or public rooms in production.
  MATCHES_SECRET: string().optional(),
  // Where shared projects are. Defaults to localhost:3001 in development and the studio's own domain.
  STUDIO_URL: url().optional(),
});
