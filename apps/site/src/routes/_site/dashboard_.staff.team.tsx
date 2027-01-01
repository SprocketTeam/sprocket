import { Button } from "@sprocket/ui/chrome/button";
import { FieldError } from "@sprocket/ui/chrome/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@sprocket/ui/chrome/select";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { Section } from "#lib/account/Section.tsx";
import { pageHead } from "#lib/head.ts";
import { Page } from "#lib/Page.tsx";
import { UsernameField } from "#lib/people/UsernameField.tsx";
import type { ListedStaff } from "#lib/server/staffAccess.ts";
import { STAFF_ROLES, type StaffRole } from "#lib/staff/permissions.ts";
import { changeStaff, loadStaff, type StaffChange } from "#lib/staff/team.ts";
import { useChange } from "#lib/teams/useChange.ts";
import { LabeledField } from "#lib/ui/LabeledField.tsx";

export const Route = createFileRoute("/_site/dashboard_/staff/team")({
  loader: () => loadStaff(),
  head: ({ loaderData }) => (loaderData ? pageHead("Staff") : {}),
  component: Team,
});

function Team() {
  const { me, staff } = Route.useLoaderData();
  const { change, busy, problem } = useChange();
  const [username, setUsername] = useState("");
  const [role, setRole] = useState<StaffRole>("support");
  const send = (data: StaffChange) => change(() => changeStaff({ data }));
  return (
    <Page narrow title="Staff">
      <Section title="Add someone">
        <form
          className="flex flex-wrap items-end gap-2 rounded-xl bg-card p-4"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (username.trim())
              void send({ do: "add", username, role }).then((done) => done && setUsername(""));
          }}
        >
          <LabeledField label="Username" htmlFor="staff-username" className="w-auto flex-1">
            <UsernameField
              id="staff-username"
              scope={{ for: "new-staff" }}
              value={username}
              onChange={setUsername}
            />
          </LabeledField>
          <RoleSelect label="Role" value={role} onChange={setRole} />
          <Button
            type="submit"
            size="lg"
            disabled={busy}
            disabledWhy={!username.trim() ? "Enter a username first" : undefined}
          >
            Add
          </Button>
        </form>
      </Section>
      <FieldError className="text-sm">{problem}</FieldError>
      <ul className="divide-y rounded-xl bg-card">
        {staff.map((person) => (
          <Member
            key={person.userId}
            person={person}
            mine={person.userId === me}
            busy={busy}
            send={(data) => void send(data)}
          />
        ))}
      </ul>
    </Page>
  );
}

function Member({
  person,
  mine,
  busy,
  send,
}: {
  person: ListedStaff;
  mine: boolean;
  busy: boolean;
  send: (change: StaffChange) => void;
}) {
  const { userId, username, email, role } = person;
  return (
    <li className="grid gap-2 p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="grid min-w-0">
          <Link
            to="/dashboard/staff/users/$id"
            params={{ id: userId }}
            className="link-quiet font-medium"
          >
            {username}
            {mine && " (you)"}
          </Link>
          <span className="truncate text-muted-fg">{email}</span>
        </span>
        <div className="flex items-center gap-1">
          <RoleSelect
            label={`Role of ${username}`}
            value={role}
            disabled={busy}
            onChange={(next) => send({ do: "set", userId, role: next })}
          />
          <Button
            variant="ghost"
            disabled={busy}
            confirm={{
              title: mine ? "Leave staff?" : `Remove ${username} from staff?`,
              description: `${mine ? "You" : "They"} leave the Sprocket Team organization and lose the staff dashboard at once. The account stays.`,
              action: "Remove",
            }}
            onClick={() => send({ do: "remove", userId })}
          >
            Remove…
          </Button>
        </div>
      </div>
      <p className="text-xs text-muted-fg">
        {STAFF_ROLES.find(({ value }) => value === role)?.description}
      </p>
    </li>
  );
}

function RoleSelect({
  label,
  value,
  disabled,
  onChange,
}: {
  label: string;
  value: StaffRole;
  disabled?: boolean;
  onChange: (role: StaffRole) => void;
}) {
  return (
    <Select
      items={[...STAFF_ROLES]}
      value={value}
      disabled={disabled}
      onValueChange={(role) => role && role !== value && onChange(role)}
    >
      <SelectTrigger aria-label={label} className="w-36 text-sm data-[size=default]:h-8">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {STAFF_ROLES.map((role) => (
          <SelectItem key={role.value} value={role.value}>
            {role.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
