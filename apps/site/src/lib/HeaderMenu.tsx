import { RiArrowRightUpLine, RiMenuLine } from "@remixicon/react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@sprocket/ui/chrome/dropdown-menu";
import { Link, type LinkProps } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { useSite, useSiteLinks } from "./site.ts";

const ROW = "min-h-9 text-sm";

/** The header's menu on phones. Pressing the button that it takes the place of loads it, so it opens at once. */
export default function HeaderMenu({
  pages,
  className,
}: {
  pages: readonly { to: LinkProps["to"]; label: string }[];
  className: string;
}) {
  const { account } = useSite();
  const links = useSiteLinks();
  const trigger = useRef<HTMLButtonElement>(null);
  const opened = useRef(false);
  // `defaultOpen` leaves focus on the page, and a press takes it into the menu.
  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    trigger.current?.focus();
    trigger.current?.click();
  }, []);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger ref={trigger} aria-label="Menu" className={className}>
        <RiMenuLine />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={6} className="w-52">
        {pages.map(({ to, label }) => (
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
