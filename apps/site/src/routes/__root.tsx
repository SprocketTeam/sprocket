import { LOGO, PRODUCT } from "@sprocket/course";
import { mountPanel } from "@sprocket/devtools/panel";
import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import { TanStackDevtools } from "@tanstack/react-devtools";
import { TanStackRouterDevtoolsPanel } from "@tanstack/react-router-devtools";
import { createServerFn } from "@tanstack/react-start";
import { lazy, Suspense } from "react";
import { NotFoundPage } from "#lib/ErrorPage.tsx";
import { Shell } from "#lib/Shell.tsx";
import { getRequest } from "#lib/server/page.ts";
import { siteDataFor } from "#lib/server/siteData.ts";
import { useIdle } from "#lib/useIdle.ts";
import appCss from "../styles.css?url";

const SharedHint = lazy(() =>
  import("@sprocket/ui/chrome/shared-hint").then(({ SharedHint }) => ({ default: SharedHint })),
);

const loadSite = createServerFn().handler(() => siteDataFor(getRequest()));

/** Whether the page isn't there: a route said so, or the address only reached a layout. */
const missing = (matches: { routeId: string; status: string; loaderData?: unknown }[]) =>
  matches.some(
    ({ routeId, status, loaderData }) =>
      status === "notFound" || (routeId === "/_site/dashboard_/staff" && !loaderData),
  ) ||
  ["__root__", "/_site", "/_site/dashboard", "/_site/dashboard_/staff"].includes(
    matches.at(-1)?.routeId ?? "",
  );

export const Route = createRootRoute({
  loader: () => loadSite(),
  // Only signing in or out, or a change on Account, makes this different.
  staleTime: Infinity,
  head: ({ matches }) => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      {
        title: missing(matches)
          ? `Page not found - ${PRODUCT}`
          : `${PRODUCT}: learn real software engineering`,
      },
      {
        name: "description",
        content:
          "Sprocket is a studio for building real apps and games in blocks or TypeScript, with a course built in.",
      },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "icon", href: LOGO },
    ],
  }),
  shellComponent: Document,
  component: Root,
  // An address that matches nothing isn't inside the site's layout.
  notFoundComponent: (props) => (
    <Shell>
      <NotFoundPage {...props} />
    </Shell>
  ),
});

function Root() {
  const idle = useIdle();
  return (
    <>
      <Outlet />
      {idle && (
        <Suspense>
          <SharedHint />
        </Suspense>
      )}
    </>
  );
}

const sprocketPanel = (node: HTMLDivElement | null) => (node ? mountPanel(node) : undefined);

function Document({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <TanStackDevtools
          config={{ position: "bottom-right" }}
          plugins={[
            { name: "Sprocket", render: <div className="h-full" ref={sprocketPanel} /> },
            { name: "TanStack Router", render: <TanStackRouterDevtoolsPanel /> },
          ]}
        />
        <Scripts />
      </body>
    </html>
  );
}
