import { PRODUCT } from "@sprocket/course";
import { createFileRoute } from "@tanstack/react-router";
import { siteAccount, siteOrigin } from "../account/session.ts";
import { embedsAllowed } from "../cloud/shares.ts";
import { ruleOfAccount, type LinkRule } from "../links/rule.ts";

// The runner other sites put in an iframe (ADR 0063). `src/player/Embed.tsx` reads the address:
// `?template=<id>`, `?share=<id>` (ADR 0066), or `?project=<URL of a .sprocket file>`, and `&autoplay`.
export const Route = createFileRoute("/embed")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const links = await linksFor(request);
        return (
          (await withoutRooms(request)) ??
          new Response(page(links), { headers: await headersFor(request) })
        );
      },
    },
  },
});

const page = (links: LinkRule) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${PRODUCT}</title>
<link rel="stylesheet" href="/embed/player.css">
</head>
<body>
<div id="root" data-embed data-outside-links="${links}"></div>
<script src="/embed/player.js"></script>
</body>
</html>
`;

const HEADERS = {
  "Content-Type": "text/html; charset=utf-8",
  // Anyone's project runs here, so the page has no origin: no cookies, account, or studio storage.
  "Content-Security-Policy":
    "sandbox allow-scripts allow-forms allow-pointer-lock allow-popups allow-popups-to-escape-sandbox; base-uri 'none'; form-action 'none'; object-src 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};

/** What links to other sites do for whoever is looking (ADR 0117). */
async function linksFor(request: Request): Promise<LinkRule> {
  if (!request.headers.has("cookie")) return "ask";
  return ruleOfAccount(await siteAccount(request).catch(() => null));
}

/** A signed-in child who opens the address itself gets it as the project's own page has it (ADR 0091). */
async function withoutRooms(request: Request): Promise<Response | undefined> {
  const url = new URL(request.url);
  if (url.searchParams.get("rooms") === "off" || !request.headers.has("cookie")) return;
  if (!(await siteAccount(request).catch(() => undefined))?.child) return;
  url.searchParams.set("rooms", "off");
  return new Response(null, {
    status: 302,
    headers: { Location: url.pathname + url.search, "Cache-Control": "no-store" },
  });
}

/** Browsers keep a shared project that can't be embedded inside Sprocket's own pages (ADR 0075). */
async function headersFor(request: Request): Promise<Record<string, string>> {
  const headers = {
    ...HEADERS,
    // The page is about whoever is signed in.
    "Cache-Control": request.headers.has("cookie") ? "private, no-store" : "public, max-age=300",
    Vary: "Cookie",
  };
  const share = new URL(request.url).searchParams.get("share");
  if (!share) return headers;
  // Not cached, so turning embeds off works at once.
  headers["Cache-Control"] = "no-store";
  if (await embedsAllowed(share)) return headers;
  const policy = `${headers["Content-Security-Policy"]}; frame-ancestors 'self' ${siteOrigin()}`;
  return { ...headers, "Content-Security-Policy": policy };
}
