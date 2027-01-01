import { createFileRoute, Link, type LinkProps } from "@tanstack/react-router";
import { pageHead } from "#lib/head.ts";
import { Page } from "#lib/Page.tsx";
import { loadOverview } from "#lib/staff/overview.ts";

export const Route = createFileRoute("/_site/dashboard_/staff/")({
  loader: () => loadOverview(),
  head: ({ loaderData }) => (loaderData ? pageHead("Staff") : {}),
  component: Overview,
});

function Overview() {
  const { comments, profiles, texts, extensions, organizations, users } = Route.useLoaderData();
  const all: { label: string; count: number | null; link: LinkProps }[] = [
    { label: "Reported comments", count: comments, link: { to: "/dashboard/staff/reports" } },
    { label: "Reported profiles", count: profiles, link: { to: "/dashboard/staff/reports" } },
    { label: "Text to review", count: texts, link: { to: "/dashboard/staff/reports" } },
    { label: "Extensions waiting", count: extensions, link: { to: "/dashboard/staff/extensions" } },
    {
      label: "Organizations in review",
      count: organizations,
      link: { to: "/dashboard/staff/organizations", search: { view: "pending" } },
    },
    { label: "Users", count: users && users.all, link: { to: "/dashboard/staff/users" } },
    { label: "New this week", count: users && users.week, link: { to: "/dashboard/staff/users" } },
    {
      label: "Banned",
      count: users && users.banned,
      link: { to: "/dashboard/staff/users", search: { view: "banned" } },
    },
  ];
  const shown = all.filter(({ count }) => count !== null);
  return (
    <Page title="Overview">
      {shown.length ? (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {shown.map(({ label, count, link }) => (
            <li key={label}>
              <Link
                {...link}
                className="motion-hover grid gap-1 rounded-xl bg-card p-4 outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/50"
              >
                <span className="font-heading text-2xl font-semibold tabular-nums">
                  {count!.toLocaleString("en-US")}
                </span>
                <span className="text-sm text-muted-fg">{label}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-fg">Nothing to show for your permissions</p>
      )}
    </Page>
  );
}
