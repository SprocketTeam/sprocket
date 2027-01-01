import { RiArrowRightUpLine, RiMenuLine } from "@remixicon/react";
import { Button } from "@sprocket/ui/chrome/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@sprocket/ui/chrome/dropdown-menu";
import { Link } from "@tanstack/react-router";
import { PRODUCT } from "@sprocket/course";
import { AccountMenu } from "./account/AccountMenu.tsx";
import { PREVIEWS } from "./previews.ts";
import { useSite, useSiteLinks } from "./site.ts";
import { ButtonAnchor, ButtonLink } from "./ui/ButtonLink.tsx";

const PAGES = [
  { to: "/explore", label: "Explore" } as const,
  ...(PREVIEWS ? [{ to: "/templates", label: "Templates" } as const] : []),
  { to: "/academy", label: "Academy" } as const,
  { to: "/news", label: "News" } as const,
];

const MAIN =
  "motion-hover shrink-0 rounded-md px-2.5 py-1 outline-none focus-visible:ring-2 focus-visible:ring-ring/50";
const OTHER = "text-muted-fg hover:text-fg";

const ROW = "min-h-9 text-sm";

/** On every page of the site but the dashboard's, which have a sidebar (ADR 0105). */
export function Header() {
  const { account } = useSite();
  const links = useSiteLinks();
  return (
    <header className="sticky top-0 z-30 border-b bg-background">
      <div className="mx-auto flex min-h-14 w-full max-w-7xl items-center gap-6 px-6 max-sm:gap-3">
        <Link to="/" className="font-heading text-lg font-semibold tracking-tight">
          {PRODUCT}
        </Link>
        <nav aria-label="Main" className="flex gap-1 text-sm max-md:hidden">
          {PAGES.map(({ to, label }) => (
            <Link
              key={to}
              to={to}
              className={MAIN}
              activeProps={{ className: "bg-accent text-fg" }}
              inactiveProps={{ className: OTHER }}
            >
              {label}
            </Link>
          ))}
          <a
            href={links.docs}
            target="_blank"
            rel="noopener"
            className={`${MAIN} ${OTHER} inline-flex items-center gap-1`}
          >
            Docs <RiArrowRightUpLine className="size-3.5" />
          </a>
        </nav>
        <div className="ml-auto flex items-center gap-2">
          {account ? (
            <>
              <ButtonAnchor href={links.studio} variant="outline" className="max-sm:hidden">
                Open Studio
              </ButtonAnchor>
              <ButtonLink to="/dashboard" variant="outline" className="max-[24rem]:hidden">
                Dashboard
              </ButtonLink>
              <AccountMenu user={account} />
            </>
          ) : (
            <>
              <ButtonLink to="/signin" variant="ghost">
                Sign In
              </ButtonLink>
              <ButtonAnchor href={links.studio} className="max-[24rem]:hidden">
                Open Studio
              </ButtonAnchor>
            </>
          )}
          <PhoneMenu />
        </div>
      </div>
    </header>
  );
}

/** The same pages where there's no room for them beside the name. */
function PhoneMenu() {
  const { account } = useSite();
  const links = useSiteLinks();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" size="icon-lg" aria-label="Menu" className="md:hidden" />}
      >
        <RiMenuLine />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={6} className="w-52">
        {PAGES.map(({ to, label }) => (
          <DropdownMenuItem
            key={to}
            className={ROW}
            render={<Link to={to} activeProps={{ className: "bg-accent" }} />}
          >
            {label}
          </DropdownMenuItem>
        ))}
        <DropdownMenuItem
          className={ROW}
          render={<a href={links.docs} target="_blank" rel="noopener" />}
        >
          Docs <RiArrowRightUpLine className="ml-auto" />
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {account && (
          <DropdownMenuItem className={ROW} render={<Link to="/dashboard" />}>
            Dashboard
          </DropdownMenuItem>
        )}
        <DropdownMenuItem className={ROW} render={<a href={links.studio} />}>
          Open Studio
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
