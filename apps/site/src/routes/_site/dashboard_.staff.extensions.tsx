import { createFileRoute, useHydrated } from "@tanstack/react-router";
import { loadStaffSubmissions } from "#lib/extensions/submissions.ts";
import { pageHead } from "#lib/head.ts";
import { Page } from "#lib/Page.tsx";
import { ExtensionSubmissions } from "#lib/reports/ExtensionSubmissions.tsx";
import { StaffList } from "#lib/staff/ListControls.tsx";
import { PAGE_SIZE, SUBMISSION_VIEWS, type ListSearch } from "#lib/staff/views.ts";

const TITLE = "Approve/Deny Extension Submissions";

export const Route = createFileRoute("/_site/dashboard_/staff/extensions")({
  validateSearch: (search: ListSearch) => search,
  loaderDeps: ({ search: { view, query, page } }) => ({ view, query, page }),
  loader: ({ deps }) => loadStaffSubmissions({ data: deps }),
  // Someone who isn't staff gets no title that says what's here.
  head: ({ loaderData }) => (loaderData ? pageHead(TITLE) : {}),
  component: Extensions,
});

function Extensions() {
  const { asked, total, submissions } = Route.useLoaderData();
  // The server doesn't know the visitor's time zone.
  const timeZone = useHydrated() ? undefined : "UTC";
  const time = (at: number) => new Date(at).toLocaleString("en-US", { timeZone });
  return (
    <Page title={TITLE}>
      <StaffList
        views={SUBMISSION_VIEWS}
        asked={asked}
        total={total}
        size={PAGE_SIZE}
        noun={["extension", "extensions"]}
      >
        {submissions.length ? (
          <ExtensionSubmissions
            submissions={submissions}
            waiting={asked.view === "waiting"}
            time={time}
          />
        ) : (
          <p className="text-sm text-muted-fg">{asked.text ? "No matches" : "No extensions"}</p>
        )}
      </StaffList>
    </Page>
  );
}
