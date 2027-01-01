import { LOGO, PRODUCT } from "@sprocket/course";
import { SharedHint } from "@sprocket/ui/chrome/shared-hint";
import { cn } from "@sprocket/ui/lib/utils";
import { useEffect } from "react";
import { HeadContent, Scripts, createRootRoute } from "@tanstack/react-router";
import { TanStackDevtools } from "@tanstack/react-devtools";
import { formDevtoolsPlugin } from "@tanstack/react-form-devtools";
import { pacerDevtoolsPlugin } from "@tanstack/react-pacer-devtools";
import { TanStackRouterDevtoolsPanel } from "@tanstack/react-router-devtools";
import { windowReady } from "../desktop/platform.ts";
import { DevtoolsBoundary } from "../devtools/DevtoolsBoundary.tsx";
import { guardPlugins } from "../devtools/guardPlugins.tsx";
import { sprocketDevtoolsPlugin } from "../devtools/plugin.ts";
import { BOOT_SCRIPT, markBooted } from "../errors/loadFailure.ts";
import { VIEWPORT } from "../zoomLock.ts";
import { readPrefs, resolveBlocks, THEME_CSS_SCRIPT, THEME_SCRIPT } from "../prefs.ts";
import appCss from "../styles.css?url";

export const Route = createRootRoute({
  beforeLoad: () => ({ prefs: readPrefs() }),
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: VIEWPORT.free },
      { title: PRODUCT },
      {
        name: "description",
        content:
          "Build apps and games in blocks or TypeScript, with scenes, a sprite editor, and templates, in your browser.",
      },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "icon", href: LOGO },
    ],
  }),
  shellComponent: RootDocument,
});

function RootDocument({ children }: { children: React.ReactNode }) {
  // The shell still renders when beforeLoad throws, leaving no context.
  const prefs = Route.useRouteContext({ select: (c) => c.prefs }) ?? readPrefs();
  useEffect(() => {
    markBooted();
    windowReady();
  }, []);
  useEffect(() => {
    // A preview needs no account.
    if (location.pathname === "/signin" || location.pathname.startsWith("/preview")) return;
    let stop: (() => void) | undefined;
    let cancelled = false;
    void import("../account/sessionWatch.ts").then(({ watchSession }) => {
      if (!cancelled) stop = watchSession();
    });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, []);

  return (
    <html
      lang="en"
      className={cn("overscroll-none", prefs.theme !== "system" && prefs.theme)}
      suppressHydrationWarning
      data-blocks={resolveBlocks(prefs.blocks, prefs.theme !== "light")}
      data-blocks-auto={prefs.blocks === "auto" ? "" : undefined}
      data-motion={prefs.motion}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: BOOT_SCRIPT }} />
        {prefs.theme === "system" && <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />}
        <script dangerouslySetInnerHTML={{ __html: THEME_CSS_SCRIPT }} />
        <HeadContent />
      </head>
      <body>
        {children}
        <SharedHint />
        <DevtoolsBoundary name="Devtools" quiet>
          <TanStackDevtools
            config={{ position: "middle-right" }}
            plugins={guardPlugins([
              sprocketDevtoolsPlugin(),
              { name: "TanStack Router", render: <TanStackRouterDevtoolsPanel /> },
              formDevtoolsPlugin(),
              pacerDevtoolsPlugin(),
            ])}
          />
        </DevtoolsBoundary>
        <Scripts />
      </body>
    </html>
  );
}
