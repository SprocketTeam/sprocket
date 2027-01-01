import { createFileRoute, redirect } from "@tanstack/react-router";
import { loadLink } from "../../../extensions/linkRoute.ts";
import { ACADEMY_ID } from "../../../extensions/owned.ts";
import { StudioScreen } from "../../../StudioScreen.tsx";

export const Route = createFileRoute("/x/$extension/$")({
  ssr: false,
  // The loader switches the open workspace, so it must only run on a real navigation.
  preload: false,
  beforeLoad: ({ params }) => {
    if (params.extension === ACADEMY_ID)
      throw redirect({ to: "/lesson/$lessonId", params: { lessonId: params._splat ?? "" } });
  },
  loader: ({ params }) => loadLink(params.extension, params._splat ?? ""),
  head: ({ loaderData }) => ({
    meta: [{ title: loaderData ? `${loaderData.title} - Sprocket` : "Sprocket" }],
  }),
  component: StudioScreen,
});
