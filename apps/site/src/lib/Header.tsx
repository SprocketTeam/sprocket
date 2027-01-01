import { RiArrowRightUpLine, RiMenuLine } from "@remixicon/react";
import { buttonVariants } from "@sprocket/ui/lib/button-variants";
import { Link } from "@tanstack/react-router";
import { PRODUCT } from "@sprocket/course";
import { lazy, Suspense, useEffect, useState } from "react";
import { PREVIEWS } from "./previews.ts";
import { useSite, useSiteLinks } from "./site.ts";
import { ButtonAnchor, ButtonLink } from "./ui/ButtonLink.tsx";
import { useIdle } from "./useIdle.ts";

const loadMenu = () => import("./HeaderMenu.tsx");
const HeaderMenu = lazy(loadMenu);
// Only for someone signed in.
const AccountMenu = lazy(() =>
  import("./account/AccountMenu.tsx").then(({ AccountMenu }) => ({ default: AccountMenu })),
);

const PAGES = [
  { to: "/explore", label: "Explore" } as const,
  ...(PREVIEWS ? [{ to: "/templates", label: "Templates" } as const] : []),
  { to: "/academy", label: "Academy" } as const,
  { to: "/news", label: "News" } as const,
];

const MAIN =
  "motion-hover shrink-0 rounded-md px-2.5 py-1 outline-none focus-visible:ring-2 focus-visible:ring-ring/50";
const OTHER = "text-muted-fg hover:text-fg";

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
              <Suspense fallback={<span className="size-8" />}>
                <AccountMenu user={account} />
              </Suspense>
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

const TRIGGER = buttonVariants({ variant: "ghost", size: "icon-lg", className: "md:hidden" });

/** The same pages where there's no room for them beside the name. The menu loads after the page, or when it's pressed. */
function PhoneMenu() {
  const [pressed, setPressed] = useState(false);
  const idle = useIdle();
  useEffect(() => {
    if (idle && matchMedia("(width < 48rem)").matches) void loadMenu().catch(() => {});
  }, [idle]);
  const closed = (
    <button
      type="button"
      aria-label="Menu"
      aria-haspopup="menu"
      aria-expanded={false}
      className={TRIGGER}
      onClick={() => setPressed(true)}
    >
      <RiMenuLine />
    </button>
  );
  if (!pressed) return closed;
  return (
    <Suspense fallback={closed}>
      <HeaderMenu pages={PAGES} className={TRIGGER} />
    </Suspense>
  );
}
