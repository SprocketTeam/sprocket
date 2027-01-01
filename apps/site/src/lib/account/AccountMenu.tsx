import { accountDetail, accountName, planOf } from "@sprocket/course";
import {
  RiBuildingLine,
  RiExpandUpDownLine,
  RiLogoutCircleRLine,
  RiLogoutBoxRLine,
  RiNotification3Line,
  RiProfileLine,
  RiShieldUserLine,
  RiSparklingLine,
  RiUserAddLine,
  RiUserLine,
} from "@remixicon/react";
import { Badge } from "@sprocket/ui/chrome/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@sprocket/ui/chrome/dropdown-menu";
import { SidebarLabel, SidebarMenuButton, useSidebar } from "@sprocket/ui/chrome/sidebar";
import { Link } from "@tanstack/react-router";
import type { ComponentProps } from "react";
import { unreadText, useUnread, type Counted } from "#lib/people/useUnread.ts";
import { SIGN_OUT, SIGN_OUT_OF_ALL, switchTo } from "./switching.ts";
import { UserAvatar } from "#lib/ui/UserAvatar.tsx";

export interface MenuAccount {
  name: string;
  username?: string | null;
  image?: string | null;
  plan?: string | null;
  /** Has the staff dashboard. */
  staff?: boolean;
  /** The organization that manages the account. */
  managedBy?: string | null;
  /** The other accounts that are signed in here. Null for someone who can't have any. */
  switching?: {
    others: { id: string; name: string; username: string | null; image: string | null }[];
    /** Where to add one, or null when there are enough. */
    add: string | null;
  } | null;
}

/** In the header. */
export function AccountMenu({ user }: { user: MenuAccount & Counted }) {
  const unread = useUnread(user);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={unread ? `Account, ${unreadText(unread)} unread notifications` : "Account"}
        className="motion-hover relative rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring/50 data-open:ring-2 data-open:ring-border"
      >
        <UserAvatar name={accountName(user)} image={user.image} />
        {!!unread && (
          <span className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full bg-info ring-2 ring-background" />
        )}
      </DropdownMenuTrigger>
      <AccountMenuContent user={user} unread={unread} align="end" sideOffset={6} />
    </DropdownMenu>
  );
}

/** At the bottom of the dashboard's sidebar, where only the picture is left when it collapses. */
export function SidebarAccountMenu({ user }: { user: MenuAccount }) {
  const { isMobile, setOpenMobile } = useSidebar();
  const detail = accountDetail(user);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <SidebarMenuButton
            size="lg"
            className="gap-2.5 p-2 text-sm transition-[color,background-color,padding] duration-(--sidebar-motion) group-data-[collapsible=icon]:p-1 data-open:bg-accent motion-reduce:transition-none"
            aria-label={`Account: ${accountName(user)}`}
          />
        }
      >
        <UserAvatar name={accountName(user)} image={user.image} className="size-7" />
        <SidebarLabel className="grid leading-tight">
          <span className="overflow-hidden font-medium [text-overflow:inherit]">
            {accountName(user)}
          </span>
          {detail && (
            <span className="overflow-hidden text-xs text-muted-fg [text-overflow:inherit]">
              {detail}
            </span>
          )}
        </SidebarLabel>
        <RiExpandUpDownLine className="text-muted-fg transition-opacity duration-(--sidebar-motion) group-data-[collapsible=icon]:opacity-0 motion-reduce:transition-none" />
      </DropdownMenuTrigger>
      <AccountMenuContent
        user={user}
        side={isMobile ? "top" : "right"}
        align="end"
        sideOffset={6}
        onGo={() => setOpenMobile(false)}
      />
    </DropdownMenu>
  );
}

/** Everything loads again, because all of it was the other account's. */
function switchAccount(id: string) {
  void switchTo({ data: id }).then(
    () => location.assign("/dashboard"),
    () => location.reload(),
  );
}

function AccountMenuContent({
  user,
  unread = null,
  onGo,
  ...props
}: {
  user: MenuAccount;
  /** Null where the bell is, and for an account that has no notifications. */
  unread?: number | null;
  onGo?: () => void;
} & Pick<ComponentProps<typeof DropdownMenuContent>, "side" | "align" | "sideOffset">) {
  const plan = planOf(user.plan);
  return (
    <DropdownMenuContent className="w-60" {...props}>
      <div className="flex items-center gap-2.5 px-2 py-2">
        <UserAvatar name={accountName(user)} image={user.image} className="size-9" />
        <div className="grid min-w-0">
          <span className="truncate text-sm font-medium">{accountName(user)}</span>
          {accountDetail(user) && (
            <span className="truncate text-xs text-muted-fg">{accountDetail(user)}</span>
          )}
        </div>
      </div>
      {user.managedBy && (
        <DropdownMenuItem onClick={onGo} render={<Link to="/dashboard/account" hash="managed" />}>
          <RiBuildingLine />
          <span className="truncate">Managed by {user.managedBy}</span>
        </DropdownMenuItem>
      )}
      <DropdownMenuSeparator />
      {user.username && (
        <DropdownMenuItem
          onClick={onGo}
          render={<Link to="/@{$username}" params={{ username: user.username }} />}
        >
          <RiProfileLine />
          Profile
        </DropdownMenuItem>
      )}
      {unread !== null && (
        <DropdownMenuItem onClick={onGo} render={<Link to="/notifications" />}>
          <RiNotification3Line />
          Notifications
          {unread > 0 && (
            <Badge className="ml-auto tabular-nums">
              {unreadText(unread)}
              <span className="sr-only"> unread</span>
            </Badge>
          )}
        </DropdownMenuItem>
      )}
      <DropdownMenuItem onClick={onGo} render={<Link to="/dashboard/account" />}>
        <RiUserLine />
        Account
      </DropdownMenuItem>
      <DropdownMenuItem onClick={onGo} render={<Link to="/dashboard/account" hash="plan" />}>
        <RiSparklingLine />
        {plan.id === "free" ? "Upgrade" : "Plan"}
        <Badge variant="secondary" className="ml-auto">
          {plan.name}
        </Badge>
      </DropdownMenuItem>
      {user.staff && (
        <DropdownMenuItem onClick={onGo} render={<Link to="/dashboard/staff" />}>
          <RiShieldUserLine />
          Staff Dashboard
        </DropdownMenuItem>
      )}
      {user.switching && (
        <>
          <DropdownMenuSeparator />
          {user.switching.others.map((other) => (
            <DropdownMenuItem key={other.id} onClick={() => switchAccount(other.id)}>
              <UserAvatar name={accountName(other)} image={other.image} className="size-5" />
              <span className="sr-only">Switch to </span>
              <span className="truncate">{accountName(other)}</span>
              {accountDetail(other) && (
                <span className="ml-auto truncate pl-2 text-muted-fg">{accountDetail(other)}</span>
              )}
            </DropdownMenuItem>
          ))}
          {user.switching.add && (
            <DropdownMenuItem render={<a href={user.switching.add} />}>
              <RiUserAddLine />
              Add account
            </DropdownMenuItem>
          )}
        </>
      )}
      <DropdownMenuSeparator />
      <DropdownMenuItem render={<a href={SIGN_OUT} />}>
        <RiLogoutBoxRLine />
        Sign out
      </DropdownMenuItem>
      {!!user.switching?.others.length && (
        <DropdownMenuItem render={<a href={SIGN_OUT_OF_ALL} />}>
          <RiLogoutCircleRLine />
          Sign out of all accounts
        </DropdownMenuItem>
      )}
    </DropdownMenuContent>
  );
}
