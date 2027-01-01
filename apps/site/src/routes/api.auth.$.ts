import { createFileRoute } from "@tanstack/react-router";
import { auth } from "#lib/server/auth.ts";

const answer = ({ request }: { request: Request }) => auth().handler(request);

export const Route = createFileRoute("/api/auth/$")({
  server: { handlers: { ANY: answer } },
});
