import { createFileRoute } from "@tanstack/react-router";
import { loadLink } from "../../extensions/linkRoute.ts";
import { ACADEMY_ID } from "../../extensions/owned.ts";
import { useStudio } from "../../project/store.ts";
import { Studio } from "../../studio.tsx";

export const Route = createFileRoute("/lesson/$lessonId")({
  ssr: false,
  preload: false,
  loader: ({ params }) => loadLink(ACADEMY_ID, params.lessonId),
  head: ({ loaderData }) => ({
    meta: [{ title: loaderData ? `${loaderData.title} - Sprocket` : "Sprocket" }],
  }),
  component: LessonRoute,
});

function LessonRoute() {
  const workspace = useStudio((s) => s.workspace);
  return <Studio key={workspace} />;
}
