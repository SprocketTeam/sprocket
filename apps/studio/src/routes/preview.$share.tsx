import { SHARE_ID } from "@sprocket/course";
import { createFileRoute, notFound } from "@tanstack/react-router";
import { extensionsReady, extensionSteps } from "../extensions/installed.ts";
import { load } from "../loading.ts";
import { previewShare } from "../preview/load.ts";
import { PreviewPage } from "../preview/PreviewPage.tsx";

// A shared project, open to anyone who has the link (ADR 0099).
export const Route = createFileRoute("/preview/$share")({
  ssr: false,
  preload: false,
  loader: async ({ params }) => {
    if (!SHARE_ID.test(params.share)) throw notFound();
    // Extensions come first, because a script can have their blocks.
    await load(extensionSteps());
    await extensionsReady();
    return previewShare(params.share);
  },
  head: ({ loaderData }) => ({
    meta: [
      { title: loaderData && "name" in loaderData ? `${loaderData.name} - Sprocket` : "Sprocket" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: PreviewRoute,
});

function PreviewRoute() {
  return <PreviewPage preview={Route.useLoaderData()} />;
}
