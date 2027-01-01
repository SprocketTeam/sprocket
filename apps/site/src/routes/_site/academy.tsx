import { createFileRoute } from "@tanstack/react-router";
import { finishedLessons } from "#lib/course/finished.ts";

export const Route = createFileRoute("/_site/academy")({ loader: () => finishedLessons() });
