import { createFileRoute } from "@tanstack/react-router";
import { savedProject, saveProject } from "../course/projects.ts";
import { asLearner, MAX_SAVE_BODY, readBody, reply } from "../course/serve.ts";

// The learner's own project in a lesson (ADR 0118).
export const Route = createFileRoute("/api/academy/projects/$id")({
  server: {
    handlers: {
      GET: ({ request, params }) =>
        asLearner(request, null, async (learner) => {
          const have = Number(new URL(request.url).searchParams.get("have")) || null;
          const found = await savedProject(learner, params.id, have);
          return found ? reply(found) : reply({ error: "No lesson with that name." }, 404);
        }),
      POST: ({ request, params }) =>
        asLearner(request, "project", async (learner) =>
          saveProject(learner, params.id, await readBody(request, MAX_SAVE_BODY)),
        ),
    },
  },
});
