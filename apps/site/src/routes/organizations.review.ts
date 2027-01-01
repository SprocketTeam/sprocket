import { createFileRoute } from "@tanstack/react-router";
import { movedTo } from "#lib/moved.ts";

export const Route = createFileRoute("/organizations/review")({
  beforeLoad: movedTo("/dashboard/staff/organizations"),
});
