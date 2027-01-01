import { createFileRoute } from "@tanstack/react-router";
import { asLearner, solutionFor } from "../course/serve.ts";

export const Route = createFileRoute("/api/academy/solution/$id")({
  server: {
    handlers: {
      GET: ({ request, params }) =>
        asLearner(request, "lesson", (learner) => solutionFor(learner, params.id)),
    },
  },
});
