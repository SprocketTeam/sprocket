import { createFileRoute, Outlet } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { DashboardSearch } from "#lib/dashboard/DashboardSearch.tsx";
import { DashboardShell } from "#lib/dashboard/DashboardShell.tsx";
import { DashboardSidebar } from "#lib/dashboard/DashboardSidebar.tsx";
import { OWN_DASHBOARD, staffPages } from "#lib/dashboard/places.ts";
import { anyStaff } from "#lib/server/staffOnly.ts";

const load = createServerFn().handler(async () => ({
  access: await anyStaff(),
  sidebarOpen: getCookie("sidebar_state") !== "false",
}));

/**
 * Staff's pages, in a dashboard apart from everyone's, so nothing of theirs is ever part of a page
 * that other people load. Each page still checks what it needs by itself.
 */
export const Route = createFileRoute("/_site/dashboard_/staff")({
  loader: () => load(),
  staleTime: Infinity,
  gcTime: 0,
  component: StaffDashboard,
});

function StaffDashboard() {
  const { access, sidebarOpen } = Route.useLoaderData();
  const pages = staffPages(access);
  return (
    <DashboardShell
      sidebarOpen={sidebarOpen}
      sidebar={
        <DashboardSidebar
          name="Staff dashboard"
          groups={[{ rows: [OWN_DASHBOARD] }, { label: "Staff", rows: pages }]}
        />
      }
      search={<DashboardSearch groups={[{ label: "Pages", places: [OWN_DASHBOARD, ...pages] }]} />}
    >
      <Outlet />
    </DashboardShell>
  );
}
