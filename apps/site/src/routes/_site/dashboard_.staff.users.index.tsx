import { Badge } from "@sprocket/ui/chrome/badge";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { PersonBadge } from "@sprocket/ui/chrome/person-badge";
import { UsernameField } from "#lib/people/UsernameField.tsx";
import { tidyUsername } from "#lib/account/username.ts";
import { pageHead } from "#lib/head.ts";
import { Page } from "#lib/Page.tsx";
import { SignUps } from "#lib/reports/SignUps.tsx";
import { loadUsers } from "#lib/reports/staff.ts";
import { StaffResult } from "#lib/reports/StaffResult.tsx";
import { useStaffAction } from "#lib/reports/useStaffAction.ts";
import type { StaffPerson } from "#lib/server/staffLists.ts";
import { Bans } from "#lib/staff/Bans.tsx";
import { StaffList } from "#lib/staff/ListControls.tsx";
import { Cell, StaffRow, StaffTable } from "#lib/staff/StaffTable.tsx";
import { AGE_NAMES, PAGE_SIZE, USER_VIEWS, type ListSearch } from "#lib/staff/views.ts";
import { Details } from "#lib/ui/Details.tsx";

export const Route = createFileRoute("/_site/dashboard_/staff/users/")({
  validateSearch: (search: ListSearch) => search,
  loaderDeps: ({ search: { view, query, page } }) => ({ view, query, page }),
  loader: ({ deps }) => loadUsers({ data: deps }),
  // Someone who isn't staff gets no title that says what's here.
  head: ({ loaderData }) => (loaderData ? pageHead("User Management") : {}),
  component: Users,
});

function Users() {
  const { signUps, elevated, mayBan, asked, total, people, bans } = Route.useLoaderData();
  const { result, time, run } = useStaffAction();
  const banned = asked.view === "banned";
  return (
    <Page title="User Management" actions={<Find />}>
      <StaffResult result={result} />
      {signUps && <SignUps {...signUps} run={run} />}
      <StaffList
        views={USER_VIEWS.filter(({ id }) => elevated || id !== "managed")}
        asked={asked}
        total={total}
        size={PAGE_SIZE}
        noun={banned ? ["ban", "bans"] : ["user", "users"]}
      >
        {!people.length && !bans.length ? (
          <p className="text-sm text-muted-fg">{asked.text ? "No matches" : "Nobody"}</p>
        ) : banned ? (
          <Bans named lifts={mayBan} bans={bans} time={time} run={run} />
        ) : (
          <People people={people} time={time} />
        )}
      </StaffList>
    </Page>
  );
}

/** Goes right to an account. A name typed by hand only searches the list. */
function Find() {
  const navigate = useNavigate();
  const [typed, setTyped] = useState("");
  return (
    <form
      className="w-56 max-sm:w-full"
      onSubmit={(event) => {
        event.preventDefault();
        const query = tidyUsername(typed);
        if (query) void navigate({ to: "/dashboard/staff/users", search: { query } });
      }}
    >
      <UsernameField
        scope={{ for: "user" }}
        value={typed}
        onChange={setTyped}
        onPick={({ id }) =>
          id && void navigate({ to: "/dashboard/staff/users/$id", params: { id } })
        }
      />
    </form>
  );
}

function People({ people, time }: { people: StaffPerson[]; time: (at: number) => string }) {
  return (
    <StaffTable heads={["User", "Email", "Age", "Joined"]}>
      {people.map((person) => (
        <StaffRow key={person.id}>
          <Cell>
            <span className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1">
                <Link
                  to="/dashboard/staff/users/$id"
                  params={{ id: person.id }}
                  className="link-quiet font-medium wrap-anywhere"
                >
                  {person.username || "No username"}
                </Link>
                <PersonBadge badge={person.badge} />
              </span>
              {person.ban && (
                <Badge variant="destructive">
                  {person.ban === "account" ? "Banned" : "Can't share"}
                </Badge>
              )}
            </span>
            <Details className="text-xs text-muted-fg">
              {person.name && <span>{person.name}</span>}
              {person.organization && <span>Managed by {person.organization}</span>}
            </Details>
          </Cell>
          <Cell className="wrap-anywhere">
            {person.email ?? <>Parent: {person.parent ?? "None"}</>}
            {person.email && !person.emailVerified && (
              <span className="block text-xs text-muted-fg">Not verified</span>
            )}
            {person.children.length > 0 && (
              <Details className="text-xs text-muted-fg">
                <span>Children:</span>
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
            )}
          </Cell>
          <Cell className="whitespace-nowrap text-muted-fg">
            {AGE_NAMES[person.ageGroup ?? ""] ?? "Unknown"}
          </Cell>
          <Cell className="whitespace-nowrap text-muted-fg tabular-nums">
            {time(person.joined)}
          </Cell>
        </StaffRow>
      ))}
    </StaffTable>
  );
}
