import { createFileRoute } from "@tanstack/react-router";
import { siteOrigin } from "../account/session.ts";
import type { AcademyIndexReply } from "../course/api.ts";
import { asLearner, academyIndex, reply } from "../course/serve.ts";

// Academy's course list and the learner's finished lessons (ADR 0036). The site's course map reads it too.
export const Route = createFileRoute("/api/academy")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        let response = await asLearner(request, null, async (learner) =>
          reply(await academyIndex(learner)),
        );
        // Most people who open the studio aren't signed in, and a 401 is an error in their console.
        if (response.status === 401)
          response = reply({ signedOut: true } satisfies AcademyIndexReply);
        const origin = request.headers.get("origin");
        if (origin === siteOrigin()) {
          response.headers.set("Access-Control-Allow-Origin", origin);
          response.headers.set("Access-Control-Allow-Credentials", "true");
          response.headers.append("Vary", "Origin");
        }
        return response;
      },
    },
  },
});
