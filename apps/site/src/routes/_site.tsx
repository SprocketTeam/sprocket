import { createFileRoute, Outlet, useMatches } from "@tanstack/react-router";
import { Shell } from "#lib/Shell.tsx";

export const Route = createFileRoute("/_site")({ component: Site });

function Site() {
  // From the page that shows and not the address, which changes before the next page loads.
  const dashboard = useMatches({
    select: (matches) =>
      matches.some(
        ({ routeId, loaderData }) =>
          routeId === "/_site/dashboard" ||
          // For anyone else, it's an address that isn't there.
          (routeId === "/_site/dashboard_/staff" && !!loaderData),
      ),
  });
  if (dashboard) return <Outlet />;
  return (
    <Shell>
      <Outlet />
    </Shell>
  );
}
