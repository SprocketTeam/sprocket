import { RiArrowLeftLine, RiBookOpenLine, type RemixiconComponentType } from "@remixicon/react";
import { LOGO, PRODUCT } from "@sprocket/course";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@sprocket/ui/chrome/sidebar";
import { Link, useLocation } from "@tanstack/react-router";
import { useId, type ReactElement } from "react";
import { SidebarAccountMenu } from "#lib/account/AccountMenu.tsx";
import { useSite, useSiteLinks } from "#lib/site.ts";
import type { Place, PlaceGroup } from "./places.ts";

/** Its groups are one dashboard's pages. */
export function DashboardSidebar({
  name,
  groups,
}: {
  /** For a screen reader. */
  name: string;
  groups: PlaceGroup[];
}) {
  const { account } = useSite();
  const { docs } = useSiteLinks();
  const { setOpenMobile } = useSidebar();
  if (!account) return null;
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="h-14 justify-center border-b">
        <Link
          to="/"
          onClick={() => setOpenMobile(false)}
          className="relative flex h-8 items-center overflow-hidden rounded-md px-2 font-heading text-lg font-semibold tracking-tight outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          {/* The sidebar slows down as it closes, so most of its way is behind it when these are done. */}
          <span className="transition-opacity delay-40 duration-80 group-data-[collapsible=icon]:opacity-0 group-data-[collapsible=icon]:delay-0 group-data-[collapsible=icon]:duration-60 motion-reduce:transition-none">
            {PRODUCT}
          </span>
          {/* As a picture, it would follow the system's light or dark mode and not the site's. */}
          <span
            aria-hidden="true"
            style={{ maskImage: `url(${LOGO})` }}
            className="absolute left-1.5 size-5 bg-fg mask-contain mask-center mask-no-repeat opacity-0 transition-opacity duration-60 group-data-[collapsible=icon]:opacity-100 group-data-[collapsible=icon]:delay-40 group-data-[collapsible=icon]:duration-80 motion-reduce:transition-none"
          />
        </Link>
      </SidebarHeader>
      <SidebarContent>
        <nav aria-label={name} className="grid gap-2 py-2">
          {groups.map(({ label, rows }) => (
            <Rows key={label ?? rows[0]?.to} label={label} rows={rows} />
          ))}
        </nav>
      </SidebarContent>
      <SidebarFooter className="border-t">
        <SidebarMenu>
          <Item
            label="Docs"
            icon={RiBookOpenLine}
            link={<a href={docs} target="_blank" rel="noopener" />}
          />
          <Item label="Main Site" icon={RiArrowLeftLine} link={<Link to="/" />} />
          <SidebarMenuItem className="-mx-0.5 mt-1">
            <SidebarAccountMenu user={account} />
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}

function Rows({ label, rows }: { label?: string; rows: Place[] }) {
  const id = useId();
  const path = useLocation({ select: (l) => l.pathname.replace(/\/$/, "") });
  return (
    <SidebarGroup>
      {label && (
        <SidebarGroupLabel id={id} className="h-7 select-none">
          {label}
        </SidebarGroupLabel>
      )}
      <SidebarMenu aria-labelledby={label && id}>
        {rows.map(({ to, label, icon }) => {
          // Home's address starts every other one.
          const exact = to === "/dashboard" || to === "/dashboard/staff";
          return (
            <Item
              key={to}
              label={label}
              icon={icon}
              active={path === to || (!exact && path.startsWith(`${to}/`))}
              link={<Link to={to} activeOptions={{ exact }} />}
            />
          );
        })}
      </SidebarMenu>
    </SidebarGroup>
  );
}

function Item({
  label,
  icon: Icon,
  link,
  active,
}: {
  label: string;
  icon: RemixiconComponentType;
  link: ReactElement;
  active?: boolean;
}) {
  const { setOpenMobile } = useSidebar();
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        render={link}
        isActive={active}
        tooltip={label}
        className="text-sm text-muted-fg data-active:text-fg"
        onClick={() => setOpenMobile(false)}
      >
        <Icon />
        <SidebarLabel>{label}</SidebarLabel>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}
