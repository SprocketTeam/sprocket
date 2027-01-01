import { Button } from "@sprocket/ui/chrome/button";
import { Checkbox } from "@sprocket/ui/chrome/checkbox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@sprocket/ui/chrome/dialog";
import { FieldError } from "@sprocket/ui/chrome/field";
import { Label } from "@sprocket/ui/chrome/label";
import { createFileRoute, Link, useHydrated, useRouter } from "@tanstack/react-router";
import { useState, type SubmitEvent } from "react";
import { STATUS_TEXT } from "#lib/account/orgStatus.ts";
import { pageHead } from "#lib/head.ts";
import { OrgStatusBadge } from "#lib/organizations/OrgStatusBadge.tsx";
import { Page } from "#lib/Page.tsx";
import { PageError } from "#lib/pageError.ts";
import type { StaffOrganization } from "#lib/server/staffLists.ts";
import { decideOrganization, loadOrganizations } from "#lib/staff/organizations.ts";
import { changeOrganization } from "#lib/staff/marks.ts";
import { StaffList } from "#lib/staff/ListControls.tsx";
import { Cell, StaffRow, StaffTable } from "#lib/staff/StaffTable.tsx";
import { useChange } from "#lib/teams/useChange.ts";
import { LabeledCheckbox } from "#lib/ui/LabeledCheckbox.tsx";
import { ORG_VIEWS, PAGE_SIZE, type ListSearch } from "#lib/staff/views.ts";

export const Route = createFileRoute("/_site/dashboard_/staff/organizations")({
  validateSearch: (search: ListSearch) => search,
  loaderDeps: ({ search: { view, query, page } }) => ({ view, query, page }),
  loader: ({ deps }) => loadOrganizations({ data: deps }),
  // Someone who isn't staff gets no title that says what's here.
  head: ({ loaderData }) => (loaderData ? pageHead("Organization Management") : {}),
  component: Organizations,
});

function Organizations() {
  const { asked, total, organizations } = Route.useLoaderData();
  // The server doesn't know the visitor's time zone.
  const timeZone = useHydrated() ? undefined : "UTC";
  const date = (at: number) => new Date(at).toLocaleDateString("en-US", { timeZone });
  return (
    <Page title="Organization Management">
      <StaffList
        views={ORG_VIEWS}
        asked={asked}
        total={total}
        size={PAGE_SIZE}
        noun={["organization", "organizations"]}
      >
        {organizations.length ? (
          <StaffTable heads={["Organization", "Owner", "Members", "Created", "Actions"]}>
            {organizations.map((org) => (
              <StaffRow key={org.id}>
                <Cell>
                  <span className="flex flex-wrap items-center gap-2 font-medium wrap-anywhere">
                    {org.name}
                    <OrgStatusBadge status={org.status} />
                  </span>
                  {org.domain && (
                    <span className="text-xs wrap-anywhere text-muted-fg">{org.domain}</span>
                  )}
                </Cell>
                <Cell className="wrap-anywhere">
                  <Owners owners={org.owners} />
                </Cell>
                <Cell className="whitespace-nowrap text-muted-fg tabular-nums">
                  {org.seats ? `${org.members} of ${org.seats}` : org.members}
                </Cell>
                <Cell className="whitespace-nowrap text-muted-fg tabular-nums">
                  {date(org.created)}
                </Cell>
                <Cell className="text-right">
                  <Review org={org} />
                </Cell>
              </StaffRow>
            ))}
          </StaffTable>
        ) : (
          <p className="text-sm text-muted-fg">{asked.text ? "No matches" : "No organizations"}</p>
        )}
      </StaffList>
    </Page>
  );
}

const Owners = ({ owners }: Pick<StaffOrganization, "owners">) =>
  owners.length ? (
    <ul>
      {owners.map((owner) => (
        <li key={owner.id}>
          <Link to="/dashboard/staff/users/$id" params={{ id: owner.id }} className="link-quiet">
            {owner.name}
          </Link>{" "}
          ({owner.email})
        </li>
      ))}
    </ul>
  ) : (
    "None"
  );

function Review({ org }: { org: StaffOrganization }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const switching = useChange();
  const approved = org.status === "approved";

  async function send(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget, event.nativeEvent.submitter);
    const wrong = await decideOrganization({ data: form }).catch((error: unknown) =>
      error instanceof PageError ? error.message : "Something went wrong",
    );
    setProblem(wrong);
    if (wrong) return;
    setOpen(false);
    await router.invalidate();
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" aria-label={`Review ${org.name}`} />}>
        Review…
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{org.name}</DialogTitle>
        </DialogHeader>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-left text-sm">
          <dt className="text-muted-fg">Status</dt>
          <dd>{org.status === "approved" ? "Approved" : STATUS_TEXT[org.status]}</dd>
          <dt className="text-muted-fg">Owner</dt>
          <dd className="wrap-anywhere">
            <Owners owners={org.owners} />
          </dd>
          <dt className="text-muted-fg">Domain</dt>
          <dd className="wrap-anywhere">{org.domain || "None"}</dd>
          <dt className="text-muted-fg">Members</dt>
          <dd>{org.members}</dd>
          <dt className="text-muted-fg">Seats</dt>
          <dd>{org.seats}</dd>
        </dl>
        <LabeledCheckbox
          label="Its people can switch between accounts"
          checked={org.switching}
          onChange={(on) => {
            if (!switching.busy)
              void switching.change(() =>
                changeOrganization({ data: { id: org.id, switching: on } }),
              );
          }}
        />
        <FieldError className="text-sm">{switching.problem}</FieldError>
        <form className="grid gap-4" onSubmit={(event) => void send(event)}>
          <input type="hidden" name="id" value={org.id} />
          {!approved && (
            <Label className="text-sm font-normal">
              <Checkbox name="consent" value="yes" required />
              The organization has consent for members under 13
            </Label>
          )}
          <FieldError className="text-sm">{problem}</FieldError>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
            {org.status !== "suspended" && (
              <Button
                type="submit"
                name="action"
                value="suspend"
                variant="destructive"
                formNoValidate
              >
                {approved ? "Suspend" : "Turn Down"}
              </Button>
            )}
            {!approved && (
              <Button type="submit" name="action" value="approve">
                Approve
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
