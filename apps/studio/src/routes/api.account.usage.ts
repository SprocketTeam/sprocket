import { createFileRoute } from "@tanstack/react-router";
import { siteOrigin, signedIn } from "../account/session.ts";
import { cloudUsage, keptInCloud, recentCloudProjects } from "../account/plan.ts";

// What someone keeps in Sprocket Cloud, for the site's home and Account pages.
export const Route = createFileRoute("/api/account/usage")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const headers: Record<string, string> = { "Cache-Control": "no-store", Vary: "Origin" };
        if (request.headers.get("origin") === siteOrigin()) {
          headers["Access-Control-Allow-Origin"] = siteOrigin();
          headers["Access-Control-Allow-Credentials"] = "true";
        }
        const account = await signedIn(request).catch(() => undefined);
        if (account === undefined)
          return Response.json(
            { error: "Couldn't reach the account server." },
            { status: 503, headers },
          );
        if (!account) return Response.json({ error: "Sign in first." }, { status: 401, headers });
        const all = new URL(request.url).searchParams.has("all");
        const [usage, kept, recent] = await Promise.all([
          cloudUsage(account.userId),
          all ? keptInCloud(account.userId) : undefined,
          all ? [] : recentCloudProjects(account.userId),
        ]);
        return Response.json({ ...usage, kept, recent: kept?.projects ?? recent }, { headers });
      },
    },
  },
});
