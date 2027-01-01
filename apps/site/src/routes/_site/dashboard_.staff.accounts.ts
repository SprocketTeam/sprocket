import { createFileRoute } from "@tanstack/react-router";
import { movedTo } from "#lib/moved.ts";

export const Route = createFileRoute("/_site/dashboard_/staff/accounts")({
  beforeLoad: movedTo("/dashboard/staff/users"),
});
