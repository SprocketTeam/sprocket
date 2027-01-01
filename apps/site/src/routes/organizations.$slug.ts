import { createFileRoute } from "@tanstack/react-router";
import { toDashboard } from "#lib/moved.ts";

export const Route = createFileRoute("/organizations/$slug")({ beforeLoad: toDashboard });
