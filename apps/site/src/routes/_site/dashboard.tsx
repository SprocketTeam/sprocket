import { createFileRoute, Outlet } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { RiAddLine, RiFolderOpenLine } from "@remixicon/react";
import { DashboardSearch } from "#lib/dashboard/DashboardSearch.tsx";
import { DashboardShell } from "#lib/dashboard/DashboardShell.tsx";
import { DashboardSidebar } from "#lib/dashboard/DashboardSidebar.tsx";
import { pagesFor, settingsFor } from "#lib/dashboard/places.ts";
import { Shell } from "#lib/Shell.tsx";
import { useSite, useSiteLinks } from "#lib/site.ts";
import { ButtonAnchor } from "#lib/ui/ButtonLink.tsx";

const load = createServerFn().handler(() => ({
  // The sidebar's own cookie, so it's the right width from the start.
  sidebarOpen: getCookie("sidebar_state") !== "false",
}));

/** Someone's own pages, in a shell of their own (ADR 0105). */
export const Route = createFileRoute("/_site/dashboard")({
  loader: () => load(),
  staleTime: Infinity,
  // Coming back reads the cookie again.
  gcTime: 0,
  component: Dashboard,
});

function Dashboard() {
  const { sidebarOpen } = Route.useLoaderData();
  const { account } = useSite();
  const links = useSiteLinks();
  // An error page can show to someone who is signed out.
  if (!account)
    return (
      <Shell>
        <Outlet />
      </Shell>
    );
  const pages = pagesFor(account);
  return (
    <DashboardShell
      sidebarOpen={sidebarOpen}
      sidebar={<DashboardSidebar name="Dashboard" groups={pages} />}
      search={
        <DashboardSearch
          groups={[
            { label: "Pages", places: pages.flatMap(({ rows }) => rows) },
            { label: "Settings", places: settingsFor(account) },
          ]}
        />
      }
      actions={
        <>
          <ButtonAnchor href={links.deviceProjects} variant="outline" className="max-md:hidden">
            <RiFolderOpenLine />
            Open Project
          </ButtonAnchor>
          <ButtonAnchor href={links.newProject}>
            <RiAddLine className="max-sm:hidden" />
            New Project
          </ButtonAnchor>
        </>
      }
    >
      <Outlet />
    </DashboardShell>
  );
}
