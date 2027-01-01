import { createFileRoute } from "@tanstack/react-router";
import { templateFromStorage } from "../project/templateStorage.ts";

// A template as a `.sprocket` file, with its art and music. Public, and the desktop app asks for it too.
// A deploy puts it in storage (`scripts/templates/publish.ts`); the dev server packs it instead.
export const Route = createFileRoute("/api/templates/$id")({
  server: {
    handlers: {
      GET: ({ params }) => templateFromStorage(/^([\w-]+)\.sprocket$/.exec(params.id)?.[1]),
    },
  },
});
