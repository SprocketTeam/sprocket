import { PRODUCT, siteUrl, studioUrl } from "@sprocket/course";
import { Button } from "@sprocket/ui/chrome/button";
import { Link } from "@tanstack/react-router";
import { ThemeSwitch } from "fumadocs-ui/layouts/shared/slots/theme-switch";
import { AccountButton } from "./account.tsx";

/** The site's header, for pages without a sidebar. */
export function Header() {
  const site = siteUrl();
  return (
    <header className="sticky top-0 z-30 border-b bg-background">
      <div className="mx-auto flex min-h-14 w-full max-w-7xl items-center gap-x-6 px-6">
        <span className="font-heading text-lg font-semibold tracking-tight cursor-default">
          <a href={site} aria-label={`${PRODUCT} home page`}>
            {PRODUCT}
          </a>{" "}
          <Link to="/" className="font-normal text-muted-fg">
            Docs
          </Link>
        </span>
        <div className="ml-auto flex items-center gap-2">
          <ThemeSwitch className="max-sm:hidden" />
          <AccountButton />
          <Button size="lg" variant="secondary" render={<a href={studioUrl()} />}>
            Open Studio
          </Button>
        </div>
      </div>
    </header>
  );
}
