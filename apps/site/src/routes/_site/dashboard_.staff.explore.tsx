import { createFileRoute } from "@tanstack/react-router";
import { loadPicks } from "#lib/explore/managePicks.ts";
import { ManagePicks } from "#lib/explore/ManagePicks.tsx";
import { PickDialog } from "#lib/explore/PickDialog.tsx";
import { pageHead } from "#lib/head.ts";
import { Page } from "#lib/Page.tsx";
import { ButtonLink } from "#lib/ui/ButtonLink.tsx";

export const Route = createFileRoute("/_site/dashboard_/staff/explore")({
  loader: () => loadPicks(),
  head: ({ loaderData }) => (loaderData ? pageHead("Manage Explore") : {}),
  component: Explore,
});

function Explore() {
  return (
    <Page
      narrow
      title="Manage Explore"
      actions={
        <div className="flex gap-2">
          <ButtonLink to="/explore" variant="outline">
            View Explore
          </ButtonLink>
          <PickDialog />
        </div>
      }
    >
      <ManagePicks picks={Route.useLoaderData()} />
    </Page>
  );
}
