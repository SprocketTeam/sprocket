import { LOGO, PRODUCT } from "@sprocket/course";
import { btnClass } from "./buttons.ts";
import { ErrorPage } from "./ErrorPage.tsx";
import { Icon } from "./icons.tsx";
import { BOOT_SCRIPT } from "./loadFailure.ts";
import { THEME_CSS_SCRIPT, THEME_SCRIPT } from "../prefs.ts";
import { VIEWPORT } from "../zoomLock.ts";
import appCss from "../styles.css?url";

// The same page the app shows when it can't load, rendered here without the app. BOOT_SCRIPT wires Retry.
export function ServerErrorPage({ theme }: { theme: string | undefined }) {
  const system = theme !== "light" && theme !== "dark";
  return (
    <html lang="en" className={system ? "overscroll-none" : `overscroll-none ${theme}`}>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content={VIEWPORT.locked} />
        <title>{PRODUCT}</title>
        <link rel="stylesheet" href={appCss} />
        <link rel="icon" href={LOGO} />
        <script dangerouslySetInnerHTML={{ __html: BOOT_SCRIPT }} />
        {system && <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />}
        <script dangerouslySetInnerHTML={{ __html: THEME_CSS_SCRIPT }} />
      </head>
      <body>
        <ErrorPage
          title="Couldn't load Sprocket"
          code={500}
          actions={
            <button type="button" className={btnClass("primary", "lg", true)} data-boot-reload>
              <Icon name="refresh" />
              Retry
            </button>
          }
        >
          Sprocket's server ran into a problem. Try again in a moment.
        </ErrorPage>
      </body>
    </html>
  );
}
