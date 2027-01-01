import { LOGO, PRODUCT } from "@sprocket/course";
import { mountPanel } from "@sprocket/devtools/panel";
import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import { TanStackDevtools } from "@tanstack/react-devtools";
import { TanStackRouterDevtoolsPanel } from "@tanstack/react-router-devtools";
import { RootProvider } from "fumadocs-ui/provider/tanstack";
import highlightCss from "../search-highlight.css?url";
import appCss from "../styles.css?url";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: `${PRODUCT} Docs` },
      {
        name: "description",
        content:
          "Help with Sprocket, and guides to the studio, the language, games, apps, and extensions.",
      },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "stylesheet", href: highlightCss },
      { rel: "icon", href: LOGO },
    ],
  }),
  component: RootComponent,
});

const sprocketPanel = (node: HTMLDivElement | null) => (node ? mountPanel(node) : undefined);

function RootComponent() {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body className="flex min-h-screen flex-col">
        <RootProvider theme={{ defaultTheme: "dark" }}>
          <Outlet />
        </RootProvider>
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
