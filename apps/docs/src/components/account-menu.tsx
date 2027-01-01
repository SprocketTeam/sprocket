import { RiHomeLine, RiLogoutBoxLine, RiUserLine } from "@remixicon/react";
import { accountDetail, accountName } from "@sprocket/course";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@sprocket/ui/chrome/dropdown-menu";
import { cn } from "@sprocket/ui/lib/utils";
import { accountHref, homeHref, signOutHref, type AccountState } from "../lib/account.tsx";

type SignedIn = Extract<AccountState, { status: "signed-in" }>["account"];

function Avatar({ user, className }: { user: SignedIn["user"]; className?: string }) {
  const initial = accountName(user).charAt(0).toUpperCase();
  return user.image ? (
    <img src={user.image} alt="" className={cn("rounded-full object-cover", className)} />
  ) : (
    <span
      className={cn(
        "inline-flex items-center justify-center rounded-full bg-fd-primary text-xs font-medium text-fd-primary-foreground",
        className,
      )}
    >
      {initial}
    </span>
  );
}

export default function AccountMenu({
  account: { user, plan },
  className,
}: {
  account: SignedIn;
  className?: string;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className={className} aria-label="Account">
        <Avatar user={user} className="size-5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-60">
        <div className="flex items-center gap-2.5 px-2 py-2">
          <Avatar user={user} className="size-8" />
          <div className="grid min-w-0">
            <span className="truncate font-medium">{accountName(user)}</span>
            {accountDetail(user) && (
              <span className="truncate text-xs text-fd-muted-foreground">
                {accountDetail(user)}
              </span>
            )}
          </div>
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem render={<a href={homeHref()} />}>
          <RiHomeLine />
          Home
        </DropdownMenuItem>
        <DropdownMenuItem render={<a href={accountHref()} />}>
          <RiUserLine />
          Account
          {plan && (
            <span className="ms-auto rounded-full bg-fd-secondary px-2 py-0.5 text-xs text-fd-muted-foreground">
              {plan.name}
            </span>
          )}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem render={<a href={signOutHref()} />}>
          <RiLogoutBoxLine />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
