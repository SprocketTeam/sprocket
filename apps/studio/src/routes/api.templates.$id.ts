import { createFileRoute } from "@tanstack/react-router";
import { TEMPLATES } from "../project/templates.ts";

// A template, built here so its code, art and music never ship in the app. Public, and asked for by the desktop app too.
export const Route = createFileRoute("/api/templates/$id")({
  server: {
    handlers: {
      GET: ({ params }) => {
        const template = TEMPLATES.find((t) => t.id === params.id);
        if (!template)
          return Response.json({ error: "No such template." }, { status: 404, headers: CORS });
        return Response.json(
          { ...template.make(), type: template.type },
          { headers: { ...CORS, "Cache-Control": "no-store" } },
        );
      },
    },
  },
});

const CORS = { "Access-Control-Allow-Origin": "*" };
