import { Badge } from "@sprocket/ui/chrome/badge";
import { Button } from "@sprocket/ui/chrome/button";
import { FieldError } from "@sprocket/ui/chrome/field";
import { Hint } from "@sprocket/ui/chrome/hint";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@sprocket/ui/chrome/popover";
import { RiNotification3Line } from "@remixicon/react";
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { errorOf } from "#lib/account/client.ts";
import type { NotificationList } from "#lib/server/notificationList.ts";
import { ButtonLink } from "#lib/ui/ButtonLink.tsx";
import { latestNotifications, readNotifications } from "./actions.ts";
import { NotificationRows } from "./NotificationRows.tsx";
import { unreadText, useUnread, type Counted } from "./useUnread.ts";

/** In the dashboard's bar. */
export function Bell({ account }: { account: Counted }) {
  const count = useUnread(account);
  return count === null ? null : <BellPopover count={count} />;
}

function BellPopover({ count }: { count: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<NotificationList | null>();
  const [problem, setProblem] = useState<string>();
  const label = count
    ? `Notifications, ${count > 99 ? "more than 99" : count} unread`
    : "Notifications";

  async function load() {
    setProblem(undefined);
    try {
      setList(await latestNotifications());
    } catch (error) {
      setProblem(errorOf(error, "Couldn't load your notifications."));
    }
  }

  async function read(which: { id: string } | { until: number }) {
    setProblem(undefined);
    try {
      await readNotifications({ data: which });
      await Promise.all([router.invalidate(), load()]);
    } catch (error) {
      setProblem(errorOf(error, "Couldn't save. Try again."));
    }
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) void load();
      }}
    >
      <Hint label="Notifications">
        <PopoverTrigger
          render={
            <Button variant="ghost" size="icon-lg" aria-label={label} className="relative">
              <RiNotification3Line />
              {count > 0 && (
                <Badge className="absolute -top-0.5 -right-0.5 h-4 min-w-4 px-1 tabular-nums">
                  {unreadText(count)}
                </Badge>
              )}
            </Button>
          }
        />
      </Hint>
      <PopoverContent
        align="end"
        sideOffset={6}
        className="w-96 max-w-[calc(100vw-1.5rem)] gap-0 p-0"
      >
        <div className="flex h-11 items-center justify-between gap-3 border-b px-4">
          <PopoverTitle>Notifications</PopoverTitle>
          {!!list?.unread && (
            <Button variant="ghost" onClick={() => void read({ until: list.loaded })}>
              Mark All as Read
            </Button>
          )}
        </div>
        {problem && <FieldError className="px-4 py-3 text-sm">{problem}</FieldError>}
        {list?.items.length ? (
          <NotificationRows
            items={list.items}
            className="max-h-96 overflow-y-auto"
            onOpen={(item) => {
              setOpen(false);
              if (!item.read) void read({ id: item.id });
            }}
          />
        ) : (
          !problem && (
            <p className="px-4 py-6 text-center text-sm text-muted-fg">
              {list === undefined ? "Loading…" : "No notifications"}
            </p>
          )
        )}
        <div className="border-t p-1.5">
          <ButtonLink
            to="/notifications"
            variant="ghost"
            className="w-full"
            onClick={() => setOpen(false)}
          >
            See All
          </ButtonLink>
        </div>
      </PopoverContent>
    </Popover>
  );
}
