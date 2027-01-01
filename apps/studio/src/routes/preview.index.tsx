import { createFileRoute } from "@tanstack/react-router";
import { extensionsReady, extensionSteps } from "../extensions/installed.ts";
import { load } from "../loading.ts";
import { previewFile } from "../preview/load.ts";
import { PreviewPage } from "../preview/PreviewPage.tsx";

// `/preview?file=<address>`: a `.sprocket` file from any site (ADR 0099).
export const Route = createFileRoute("/preview/")({
  ssr: false,
  preload: false,
  validateSearch: (search: Record<string, unknown>) => ({
    file: typeof search.file === "string" ? search.file : "",
  }),
  loaderDeps: ({ search }) => ({ file: search.file }),
  loader: async ({ deps }) => {
    await load(extensionSteps());
    await extensionsReady();
    return previewFile(deps.file);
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
