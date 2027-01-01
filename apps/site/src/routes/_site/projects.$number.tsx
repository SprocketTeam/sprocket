import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "#lib/head.ts";
import { loadShared } from "#lib/shared/load.ts";
import { SharedProject } from "#lib/shared/SharedProject.tsx";

// A public project (ADR 0102).
export const Route = createFileRoute("/_site/projects/$number")({
  loader: ({ params, location }) =>
    loadShared({ data: { at: params.number, search: location.searchStr } }),
  head: ({ loaderData }) => {
    if (!loaderData) return {};
    const { meta } = pageHead(loaderData.shared.name);
    return { meta: [...meta, { name: "robots", content: "noindex" }] };
  },
  component: Page,
});

function Page() {
  return <SharedProject page={Route.useLoaderData()} />;
}
