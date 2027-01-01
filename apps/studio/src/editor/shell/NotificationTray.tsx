import { RiNotificationLine, RiNotificationBadgeLine } from "@remixicon/react";
import { Button } from "@sprocket/ui/chrome/button";
import { Empty, EmptyDescription } from "@sprocket/ui/chrome/empty";
import { Popover, PopoverContent, PopoverTrigger } from "@sprocket/ui/chrome/popover";
import { ScrollArea } from "@sprocket/ui/chrome/scroll-area";
import { Tooltip, TooltipContent, TooltipTrigger } from "@sprocket/ui/chrome/tooltip";
import { cn } from "@sprocket/ui/lib/utils";
import { useState } from "react";
import {
  clearNotifications,
  dismiss,
  markAllRead,
  useNotifications,
  type Notification,
} from "./notifications.ts";
import { hideToastsNow } from "./toastStack.ts";
import { NotificationItem } from "./NotificationItem.tsx";
import { detailClass, titleClass } from "./notificationItem.ts";

function ago(time: number) {
  const seconds = Math.max(0, Math.round((Date.now() - time) / 1000));
  if (seconds < 60) return "Just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  return hours < 24 ? `${hours}h ago` : `${Math.round(hours / 24)}d ago`;
}

export function NotificationTray() {
  const items = useNotifications();
  const unread = items.filter((n) => !n.read).length;
  const Icon = unread ? RiNotificationBadgeLine : RiNotificationLine;

  const [open, setOpen] = useState(false);
  const onOpenChange = (next: boolean) => {
    setOpen(next);
    if (next) hideToastsNow();
    else markAllRead();
  };

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <Tooltip>
        <TooltipTrigger
          render={
            <PopoverTrigger
              aria-label={unread ? `Notifications (${unread} unread)` : "Notifications"}
              className="relative flex h-full items-center gap-1 px-1.5 hover:bg-fg/10"
            />
          }
        >
          <Icon className="size-3.5" />
          {unread > 0 && (unread > 9 ? "9+" : unread)}
        </TooltipTrigger>
        <TooltipContent side="top">Notifications</TooltipContent>
      </Tooltip>
      <PopoverContent side="top" align="end" className="w-80 gap-0 p-0">
        <div className="flex items-center justify-between border-b px-3 py-2">
          <span className="text-sm font-medium">Notifications</span>
          {items.length > 0 && (
            <Button size="xs" variant="secondary" onClick={clearNotifications}>
              Clear all
            </Button>
          )}
        </div>
        {items.length === 0 ? (
          <Empty className="py-6">
            <EmptyDescription>No notifications</EmptyDescription>
          </Empty>
        ) : (
          <ScrollArea className="max-h-80">
            <ul className="divide-y">
              {items.map((n) => (
                <Row key={n.id} n={n} onAction={() => onOpenChange(false)} />
              ))}
            </ul>
          </ScrollArea>
        )}
      </PopoverContent>
    </Popover>
  );
}

function Row({ n, onAction }: { n: Notification; onAction: () => void }) {
  return (
    <li>
      <NotificationItem
        kind={n.kind}
        title={<p className={cn(titleClass, !n.read && "font-medium")}>{n.title}</p>}
        detail={n.detail && <p className={detailClass}>{n.detail}</p>}
        meta={`${n.source ? `${n.source} / ` : ""}${ago(n.time)}`}
        actions={n.actions}
        onAction={onAction}
        closeLabel="Dismiss"
        onClose={() => dismiss(n.id)}
      />
    </li>
  );
}
