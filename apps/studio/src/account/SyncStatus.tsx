import {
  RiCheckLine,
  RiCloudLine,
  RiCloudOffLine,
  RiErrorWarningLine,
  RiLoader4Line,
  RiRefreshLine,
  type RemixiconComponentType,
} from "@remixicon/react";
import { useEffect, useState } from "react";
import { Button } from "@sprocket/ui/chrome/button";
import { DropdownMenuItem } from "@sprocket/ui/chrome/dropdown-menu";
import { Hint } from "../ui/Hint.tsx";
import { cn } from "@sprocket/ui/lib/utils";
import { showSettingsCategory } from "../settings/category.ts";
import { openSettings } from "../editor/shell/dock/dock.ts";
import { useSetting } from "../settings.ts";
import { useAccount } from "./client.ts";
import {
  describeSync,
  describeSyncAgo,
  syncNow,
  useSyncState,
  type SyncStatus,
} from "./settingsSync.ts";

const ICONS: Record<SyncStatus, RemixiconComponentType> = {
  off: RiRefreshLine,
  syncing: RiLoader4Line,
  synced: RiCheckLine,
  offline: RiCloudOffLine,
  error: RiErrorWarningLine,
};

function useSync() {
  const signedIn = Boolean(useAccount()?.user);
  const sync = useSyncState();
  return { sync, signedIn, text: describeSync(sync, signedIn), Icon: ICONS[sync.status] };
}

function useNow(ms: number) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(timer);
  }, [ms]);
  return now;
}

/** Under Settings > Sync Settings while it's on: where sync stands, with Sync Now. */
export function SyncStatusControl() {
  const { sync, signedIn, Icon } = useSync();
  const on = useSetting("account.syncSettings");
  const now = useNow(30_000);
  if (!on) return null;
  return (
    <div className="mt-2 ml-6 flex flex-col gap-1.5 text-xs">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span
          role="status"
          className={cn(
            "flex items-center gap-1.5",
            sync.status === "error" ? "text-destructive" : "text-muted-fg",
          )}
        >
          <Icon className={cn("size-3.5", sync.status === "syncing" && "animate-spin")} />
          {describeSyncAgo(sync, signedIn, now)}
        </span>
        {signedIn && (
          <Button
            size="xs"
            variant="outline"
            disabled={sync.status === "syncing"}
            onClick={() => void syncNow()}
          >
            Sync Now
          </Button>
        )}
      </div>
      {sync.status === "error" && sync.error && <span className="text-muted-fg">{sync.error}</span>}
    </div>
  );
}

/** The account menu's line about sync; opens Settings > Account. */
export function SyncMenuItem() {
  const { sync, text, Icon } = useSync();
  return (
    <DropdownMenuItem
      onClick={() => {
        openSettings();
        showSettingsCategory("Account");
      }}
    >
      <Icon className={cn(sync.status === "syncing" && "animate-spin")} />
      <span className={cn(sync.status === "error" && "text-destructive")}>{text}</span>
    </DropdownMenuItem>
  );
}

/** Settings' header: a cloud for where sync stands; opens Settings > Account. */
export function SyncStatusButton() {
  const { sync, signedIn, text } = useSync();
  const off = !signedIn || sync.status === "off" || sync.status === "offline";
  const Icon = off ? RiCloudOffLine : RiCloudLine;
  return (
    <Hint label={text}>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={text}
        className={cn(
          off && "text-muted-fg",
          sync.status === "error" && "text-destructive",
          sync.status === "syncing" && "animate-pulse",
        )}
        onClick={() => showSettingsCategory("Account")}
      >
        <Icon />
      </Button>
    </Hint>
  );
}
