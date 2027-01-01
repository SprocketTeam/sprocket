import { createFileRoute } from "@tanstack/react-router";
import { createFromSource } from "fumadocs-core/search/server";
import { source } from "../../lib/source.ts";

const create = () => createFromSource(source, { language: "english" });
let ready: ReturnType<typeof create> | null = null;

// Indexing loads every page, and in dev all at once drops the Worker's connection to Vite.
async function loadPages(atOnce = 6) {
  const loads = source
    .getPages()
    .map((page) => (page.data as { load?: () => Promise<unknown> }).load)
    .filter((load) => load !== undefined);
  for (let i = 0; i < loads.length; i += atOnce)
    await Promise.all(loads.slice(i, i + atOnce).map((load) => load()));
}

// A Worker cancels a request's promises when the request ends, and typing aborts earlier
// searches, so a search never waits on another request's build: only a finished one is shared.
export const Route = createFileRoute("/api/search")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        if (ready) return ready.GET(request);
        await loadPages();
        const server = create();
        const response = await server.GET(request);
        if (response.ok) ready = server;
        return response;
      },
    },
  },
});
