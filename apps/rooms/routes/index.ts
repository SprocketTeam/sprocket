import { defineHandler } from "void";
import { DEV, DOMAIN } from "../src/studio.ts";

// Only games talk to this server, so a person who opens its address wants the site.
export const GET = defineHandler((c) => {
  const { hostname } = new URL(c.req.url);
  return c.redirect(DEV ? `http://${hostname}:3000/` : `https://${DOMAIN}/`, 302);
});
