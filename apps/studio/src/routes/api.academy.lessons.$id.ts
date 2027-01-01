import { createFileRoute } from "@tanstack/react-router";
import { asLearner, lessonFor, reply } from "../course/serve.ts";

// One lesson at a time, without its answers or hidden checks' steps.
export const Route = createFileRoute("/api/academy/lessons/$id")({
  server: {
    handlers: {
      GET: ({ request, params }) =>
        asLearner(request, "lesson", async (learner) => {
          const found = await lessonFor(learner, params.id);
          return found ? reply(found) : reply({ error: "No lesson with that name." }, 404);
        }),
    },
  },
});
