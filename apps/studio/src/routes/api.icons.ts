import { createFileRoute } from "@tanstack/react-router";

const MOST = 200;

// The outlines of the icons an embed shows, `?names=add-line,pencil-line`, so it doesn't load them all.
export const Route = createFileRoute("/api/icons")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const names = new URL(request.url).searchParams.get("names")?.split(",") ?? [];
        const { iconSet } = await import("../project/iconSet.ts");
        const set = iconSet();
        const found = names.slice(0, MOST).flatMap((name) => {
          const d = set.get(name);
          return d ? [[name, d] as const] : [];
        });
        return Response.json(Object.fromEntries(found), {
          headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=86400" },
        });
      },
    },
  },
});
