import { accountDetail, accountName } from "@sprocket/course";
import { RiUser3Line } from "@remixicon/react";
import type { ReactNode } from "react";
import { Avatar, AvatarFallback, AvatarImage } from "@sprocket/ui/chrome/avatar";
import { Button } from "@sprocket/ui/chrome/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@sprocket/ui/chrome/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@sprocket/ui/chrome/tooltip";
import {
  accountSite,
  openAccountPage,
  openSignIn,
  signOut,
  useAccount,
  type AccountPath,
} from "../account/client.ts";
import { signInFromDesktop } from "../account/signIn.ts";
import { SyncMenuItem } from "../account/SyncStatus.tsx";
import { isDesktop } from "../desktop/platform.ts";

function AccountLink({ path, children }: { path: AccountPath; children: ReactNode }) {
  return (
    <DropdownMenuItem
      render={<a href={`${accountSite()}${path}`} target="_blank" rel="noopener" />}
      onClick={(e) => {
        // The desktop app opens the site in the browser instead.
        if (isDesktop()) {
          e.preventDefault();
          void openAccountPage(path);
        }
      }}
    >
      {children}
    </DropdownMenuItem>
  );
}

/** Who's signed in, at the bottom of the activity bar. */
export function AccountMenu() {
  const info = useAccount();
  const user = info?.user;
  const isPending = info === undefined;
  const desktop = isDesktop();
  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger
          render={
            <DropdownMenuTrigger
              render={<Button size="icon" variant="ghost" aria-label="Accounts" />}
            />
          }
        >
          <Avatar size="xs">
            {user?.image && <AvatarImage src={user.image} alt="" />}
            <AvatarFallback>
              {user ? (
                accountName(user).slice(0, 1).toUpperCase()
              ) : (
                <RiUser3Line className="size-3" />
              )}
            </AvatarFallback>
          </Avatar>
        </TooltipTrigger>
        <TooltipContent side="right">{user ? accountName(user) : "Accounts"}</TooltipContent>
      </Tooltip>
      <DropdownMenuContent side="right" align="end" className="min-w-56">
        {user ? (
          <DropdownMenuGroup>
            <DropdownMenuLabel className="grid">
              <span className="truncate text-fg">{accountName(user)}</span>
              {accountDetail(user) && (
                <span className="truncate font-normal">{accountDetail(user)}</span>
              )}
            </DropdownMenuLabel>
            <AccountLink path="/dashboard/account">Account</AccountLink>
            <AccountLink path="/dashboard/cloud">Cloud</AccountLink>
            {info.organizations && (
              <AccountLink path="/dashboard/organizations">Organizations</AccountLink>
            )}
            <DropdownMenuSeparator />
            <SyncMenuItem />
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => void signOut()}>Sign Out</DropdownMenuItem>
          </DropdownMenuGroup>
        ) : (
          <DropdownMenuGroup>
            <DropdownMenuLabel>Not Signed In</DropdownMenuLabel>
            {desktop ? (
              <DropdownMenuItem disabled={isPending} onClick={() => signInFromDesktop()}>
                Sign In with Browser…
              </DropdownMenuItem>
            ) : (
              <>
                <DropdownMenuItem disabled={isPending} onClick={() => openSignIn("signIn")}>
                  Sign In…
                </DropdownMenuItem>
                <DropdownMenuItem disabled={isPending} onClick={() => openSignIn("signUp")}>
                  Create Account…
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuGroup>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
