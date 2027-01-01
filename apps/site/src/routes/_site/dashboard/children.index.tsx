import { EmptyCard } from "#lib/ui/EmptyCard.tsx";
import { RiAddLine } from "@remixicon/react";
import { Button } from "@sprocket/ui/chrome/button";
import { createFileRoute, notFound, Link } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { db } from "void/db";
import { LocalDate } from "#lib/account/sections/LocalDate.tsx";
import { AddChild } from "#lib/children/AddChild.tsx";
import { monthName } from "#lib/children/monthName.ts";
import { TeenList, TeenRequest } from "#lib/children/Teens.tsx";
import { pageHead } from "#lib/head.ts";
import { Page } from "#lib/Page.tsx";
import { auth } from "#lib/server/auth.ts";
import { getRequest, keepPrivate, signInFirst } from "#lib/server/page.ts";
import { teensFor } from "#lib/server/parentLinks.ts";
import { sessionOf } from "#lib/server/session.ts";
import { ButtonLink } from "#lib/ui/ButtonLink.tsx";

const load = createServerFn()
  .validator((path: string) => String(path))
  .handler(async ({ data: path }) => {
    const request = getRequest();
    const session = await sessionOf(request);
    if (!session) return signInFirst(path);
    keepPrivate();
    const { ageGroup } = session.user;
    if (ageGroup === "child" || ageGroup === "teen") throw notFound();
    const [managed, seen] = await Promise.all([
      auth().api.listChildren({ headers: request.headers }),
      teensFor(db, session.user.id),
    ]);
    return { ...managed, ...seen };
  });

export const Route = createFileRoute("/_site/dashboard/children/")({
  loader: ({ location }) => load({ data: location.href }),
  head: () => pageHead("Children"),
  component: Children,
});

type Child = ReturnType<typeof Route.useLoaderData>["children"][number];

function Children() {
  const { state, open, children, requests, teens } = Route.useLoaderData();
  const [adding, setAdding] = useState(false);
  const others = (
    <>
      {requests.map((request) => (
        <TeenRequest key={request.id} {...request} />
      ))}
      {teens.length > 0 && <TeenList teens={teens} />}
    </>
  );
  if (state !== "ok")
    return (
      <Page title="Children" narrow>
        {state === "verify" ? <VerifyFirst /> : <NotHere />}
        {others}
      </Page>
    );
  return (
    <Page
      title="Children"
      narrow
      actions={
        open &&
        !adding && (
          <Button size="lg" onClick={() => setAdding(true)}>
            <RiAddLine />
            Add Child
          </Button>
        )
      }
    >
      {adding && <AddChild onClose={() => setAdding(false)} />}
      {children.length ? (
        <ChildList items={children} />
      ) : (
        !adding &&
        !requests.length &&
        !teens.length && (
          <EmptyCard
            title="No children's accounts"
            description={
              open
                ? "Add an account for a child under 13. If your child asks for one with your email and you allow it, it shows here too."
                : "Accounts for people under 13 aren't open yet."
            }
          />
        )
      )}
      {others}
    </Page>
  );
}

function VerifyFirst() {
  return (
    <EmptyCard
      title="Verify your email first"
      description="Children's accounts and requests go by a parent's email, so we need to know that yours is yours."
    >
      <ButtonLink to="/dashboard/account" hash="security" variant="secondary">
        Verify Email
      </ButtonLink>
    </EmptyCard>
  );
}

function NotHere() {
  return (
    <EmptyCard
      title="This account can't manage children's accounts"
      description={
        <>
          It doesn't say that you're 18 or older. You can manage a child's account with the link we
          emailed you, or{" "}
          <Link to="/parents" className="link">
            get a new link
          </Link>
          .
        </>
      }
    />
  );
}

function ChildList({ items }: { items: Child[] }) {
  return (
    <ul className="divide-y overflow-hidden rounded-xl bg-card">
      {items.map((child) => (
        <li key={child.id}>
          <Link
            to="/dashboard/children/$id"
            params={{ id: child.id }}
            className="motion-hover flex items-center justify-between gap-4 px-4 py-3 text-sm hover:bg-accent"
          >
            <span className="grid min-w-0">
              <span className="truncate font-medium">{child.username}</span>
              {child.teenFrom && (
                <span className="text-muted-fg">Under 13 until {monthName(child.teenFrom)}</span>
              )}
            </span>
            <span className="shrink-0 text-muted-fg">
              {child.lastUsed ? (
                <>
                  Last used <LocalDate date={child.lastUsed} />
                </>
              ) : (
                "Not signed in"
              )}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
