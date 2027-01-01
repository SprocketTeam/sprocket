import { createFileRoute } from "@tanstack/react-router";
import { asLearner, check, readBody, reply } from "../course/serve.ts";

// Runs a lesson's checks on the learner's project, hidden ones included; a full pass finishes it.
export const Route = createFileRoute("/api/academy/check")({
  server: {
    handlers: {
      POST: ({ request }) =>
        asLearner(request, "check", async (learner) =>
          reply(await check(learner, await readBody(request))),
        ),
    },
  },
});
