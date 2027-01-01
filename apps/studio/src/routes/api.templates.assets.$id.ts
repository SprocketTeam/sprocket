import { createFileRoute } from "@tanstack/react-router";
import { templateAssetFromStorage } from "../project/templateStorage.ts";

// One picture, sound, or font of a template by its id, for projects made before templates were files.
export const Route = createFileRoute("/api/templates/assets/$id")({
  server: { handlers: { GET: ({ params }) => templateAssetFromStorage(params.id) } },
});
