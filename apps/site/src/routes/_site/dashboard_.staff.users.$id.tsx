import { ORG_ROLE_NAMES } from "@sprocket/course";
import { Button } from "@sprocket/ui/chrome/button";
import { createFileRoute, Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { roleOf } from "#lib/account/org.ts";
import { Section } from "#lib/account/Section.tsx";
import { PersonBadge } from "@sprocket/ui/chrome/person-badge";
import { pageHead } from "#lib/head.ts";
import { Page } from "#lib/Page.tsx";
import { OwnerBans } from "#lib/reports/OwnerBans.tsx";
import { ResetUsername } from "#lib/reports/ResetUsername.tsx";
import { loadUser } from "#lib/reports/staff.ts";
import { StaffResult } from "#lib/reports/StaffResult.tsx";
import { useStaffAction } from "#lib/reports/useStaffAction.ts";
import { Bans } from "#lib/staff/Bans.tsx";
import { UserMarks } from "#lib/staff/UserMarks.tsx";
import { AGE_NAMES } from "#lib/staff/views.ts";
import { Details } from "#lib/ui/Details.tsx";

export const Route = createFileRoute("/_site/dashboard_/staff/users/$id")({
  loader: ({ params }) => loadUser({ data: params.id }),
  head: ({ loaderData }) => (loaderData ? pageHead(loaderData.username ?? "User") : {}),
  component: User,
});

function User() {
  const person = Route.useLoaderData();
  const { result, time, run, onSubmit } = useStaffAction();
  const username = person.username ?? "";
  const facts: { name: string; value: ReactNode }[] = [
    ...(person.name ? [{ name: "Name", value: person.name }] : []),
    person.email
      ? { name: "Email", value: `${person.email}${person.emailVerified ? "" : " (not verified)"}` }
      : { name: "Parent's or guardian's email", value: person.parent ?? "None" },
    { name: "Age", value: AGE_NAMES[person.ageGroup ?? ""] ?? "Unknown" },
    { name: "Joined", value: time(person.joined) },
    ...(person.organization ? [{ name: "Managed by", value: person.organization }] : []),
    ...(person.organizations.length
      ? [
          {
            name: "Organizations",
            value: person.organizations
              .map(({ name, role }) => `${name} (${ORG_ROLE_NAMES[roleOf(role)]})`)
              .join(", "),
          },
        ]
      : []),
    ...(person.children.length
      ? [
          {
            name: "Children",
            value: (
              <Details>
                {person.children.map((child) => (
                  <Link
                    key={child.id}
                    to="/dashboard/staff/users/$id"
                    params={{ id: child.id }}
                    className="link"
                  >
                    {child.username}
                  </Link>
                ))}
              </Details>
            ),
          },
        ]
      : []),
    {
      name: "Profile",
      value: (
        <Link to="/@{$username}" params={{ username }} className="link">
          View Profile
        </Link>
      ),
    },
  ];

  function suspend() {
    const fields = new FormData();
    fields.set("action", "parent-email");
    fields.set("username", username);
    void run(fields);
  }

  return (
    <Page
      narrow
      title={
        <span className="inline-flex items-center gap-2">
          {username || "No username"}
          <PersonBadge badge={person.badge} className="size-5" />
        </span>
      }
      back={
        <Link to="/dashboard/staff/users" className="text-sm text-muted-fg hover:text-fg">
          Users
        </Link>
      }
    >
      <StaffResult result={result} />
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 rounded-xl bg-card p-4 text-sm">
        {facts.map(({ name, value }) => (
          <div key={name} className="contents">
            <dt className="text-muted-fg">{name}</dt>
            <dd className="wrap-anywhere">{value}</dd>
          </div>
        ))}
      </dl>
      {username && person.mayReset && (
        <Section title="Username">
          <ResetUsername username={username} onSubmit={onSubmit} />
        </Section>
      )}
      {person.mayMark && (
        <UserMarks id={person.id} badge={person.badge} switching={person.switching} />
      )}
      <Section title="Bans">
        {person.bans.length ? (
          <Bans lifts={person.mayBan} bans={person.bans} time={time} run={run} />
        ) : (
          <p className="text-sm text-muted-fg">None</p>
        )}
        {person.mayBan && (
          <OwnerBans owner={person.owner} username={username} time={time} run={run} />
        )}
        {/* Allowed with the child's own email (ADR 0109). */}
        {person.mayBan && person.parent && person.owner.now !== "account" && (
          <div>
            <Button
              size="lg"
              variant="destructive"
              confirm={{
                title: `Suspend ${username}?`,
                description:
                  "They can't use the account. It says that the email that allowed it was their own, and how to appeal. The same goes to that email.",
                action: "Suspend",
              }}
              onClick={suspend}
            >
              Not a Parent's Email…
            </Button>
          </div>
        )}
      </Section>
    </Page>
  );
}
