import { createFileRoute } from "@tanstack/react-router";
import { movedTo } from "#lib/moved.ts";

export const Route = createFileRoute("/reports")({
  beforeLoad: movedTo("/dashboard/staff/reports"),
});
