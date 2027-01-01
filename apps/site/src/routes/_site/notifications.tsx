import { FieldError } from "@sprocket/ui/chrome/field";
import { Button } from "@sprocket/ui/chrome/button";
import { createFileRoute, notFound, useRouter } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { errorOf } from "#lib/account/client.ts";
import { pageHead } from "#lib/head.ts";
import { Page } from "#lib/Page.tsx";
import { readNotifications } from "#lib/people/actions.ts";
import { NotificationRows } from "#lib/people/NotificationRows.tsx";
import { pageNumber } from "#lib/people/pageNumber.ts";
import { Pager } from "#lib/people/Pager.tsx";
import { notificationList } from "#lib/server/notificationList.ts";
import { getRequest, keepPrivate, signInFirst } from "#lib/server/page.ts";
import { sessionOf } from "#lib/server/session.ts";

const load = createServerFn()
  .validator((page: unknown) => pageNumber(page))
  .handler(async ({ data: page }) => {
    const session = await sessionOf(getRequest());
    if (!session) return signInFirst("/notifications");
    keepPrivate();
    const list = await notificationList(session.user.id, page);
    if (!list) throw notFound();
    return list;
  });

export const Route = createFileRoute("/_site/notifications")({
  validateSearch: (search: { page?: string }) => search,
  loaderDeps: ({ search }) => ({ page: pageNumber(search.page) }),
  loader: ({ deps }) => load({ data: deps.page }),
  head: () => pageHead("Notifications"),
  component: Notifications,
});

function Notifications() {
  const { page, loaded, unread, more, items } = Route.useLoaderData();
  const router = useRouter();
  const [problem, setProblem] = useState<string>();

  async function read(which: { id: string } | { until: number }) {
    setProblem(undefined);
    try {
      await readNotifications({ data: which });
      await router.invalidate();
    } catch (error) {
      setProblem(errorOf(error, "Couldn't save. Try again."));
    }
  }

  return (
    <Page
      narrow
      title="Notifications"
      actions={
        unread > 0 && (
          <Button size="lg" variant="outline" onClick={() => void read({ until: loaded })}>
            Mark All as Read
          </Button>
        )
      }
    >
      <FieldError className="text-sm">{problem}</FieldError>
      {items.length ? (
        <NotificationRows
          items={items}
          className="rounded-xl bg-card"
          onOpen={(item) => {
            if (!item.read) void read({ id: item.id });
          }}
        />
      ) : (
        <p className="text-sm text-muted-fg">No notifications</p>
      )}
      <Pager page={page} more={more} />
    </Page>
  );
}
