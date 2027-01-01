import { createFileRoute } from "@tanstack/react-router";
import { answer, asLearner, readBody, reply } from "../course/serve.ts";

// Grades one question; the explanation comes back only with the right answer.
export const Route = createFileRoute("/api/academy/answer")({
  server: {
    handlers: {
      POST: ({ request }) =>
        asLearner(request, "answer", async (learner) =>
          reply(await answer(learner, await readBody(request))),
        ),
    },
  },
});
