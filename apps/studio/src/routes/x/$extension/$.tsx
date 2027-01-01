import { createFileRoute, redirect } from "@tanstack/react-router";
import { loadLink } from "../../../extensions/linkRoute.ts";
import { ACADEMY_ID } from "../../../extensions/owned.ts";
import { useStudio } from "../../../project/store.ts";
import { Studio } from "../../../studio.tsx";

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
  component: ExtensionRoute,
});

function ExtensionRoute() {
  const workspace = useStudio((s) => s.workspace);
  return <Studio key={workspace} />;
}
