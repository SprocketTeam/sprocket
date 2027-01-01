import { ORG_ROLE_NAMES, ORG_ROLES, type OrgRole } from "@sprocket/course";
import { Button } from "@sprocket/ui/chrome/button";
import { DatePicker } from "@sprocket/ui/chrome/date-picker";
import { FieldError } from "@sprocket/ui/chrome/field";
import { Input } from "@sprocket/ui/chrome/input";
import { PickAll, PickBox, PickList } from "@sprocket/ui/chrome/pick-list";
import { useState } from "react";
import { changeOrg } from "#lib/organizations/actions.ts";
import { GRACE_DAYS } from "#lib/organizations/managed.ts";
import { useChange } from "#lib/teams/useChange.ts";
import { Details } from "#lib/ui/Details.tsx";
import { LabeledField } from "#lib/ui/LabeledField.tsx";
import { UserAvatar } from "#lib/ui/UserAvatar.tsx";
import { authClient } from "../client.ts";
import { roleOf, type Organization, type Person } from "../org.ts";
import { Section } from "../Section.tsx";
import { LocalDate } from "../sections/LocalDate.tsx";
import { RoleSelect } from "./RoleSelect.tsx";

const order = (person: Person) => ORG_ROLES.indexOf(roleOf(person.role));

/** The end is the start of the next day, in UTC. */
const lastDay = (endsAt: string) => new Date(new Date(endsAt).getTime() - 1);

export function People({
  org,
  me,
  manage,
  online,
}: {
  org: Organization;
  me: string;
  manage: boolean;
  /** User ids, and empty for anyone who can't see them. */
  online: string[];
}) {
  const { change, busy, problem, setProblem } = useChange();
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const search = query.trim().toLowerCase();
  const people = org.members
    .filter(({ user }) => `${user.name} ${user.email}`.toLowerCase().includes(search))
    .toSorted((a, b) => order(a) - order(b) || a.user.name.localeCompare(b.user.name));
  const changeable = (person: Person) =>
    manage && person.userId !== me && roleOf(person.role) !== "owner";
  const shown = people.filter(changeable).map((person) => person.userId);
  // Someone can leave while they're picked.
  const chosen = picked.filter((id) => org.members.some((person) => person.userId === id));

  async function changeRole(person: Person, role: OrgRole) {
    await change(async () => {
      const { error } = await authClient.organization.updateMemberRole({
        memberId: person.id,
        role,
        organizationId: org.id,
      });
      if (error) throw new Error(error.message ?? "Couldn't change the role.");
    });
  }

  // People that a search hides stay picked.
  const pick = (value: string[]) =>
    setPicked([...chosen.filter((id) => !shown.includes(id)), ...value]);

  return (
    <Section title="People">
      {org.members.length > 8 && (
        <Input
          type="search"
          aria-label="Search people"
          placeholder="Search"
          className="h-8 text-sm"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      )}
      <PickList
        className="grid gap-3"
        order={shown}
        value={shown.filter((id) => chosen.includes(id))}
        onValueChange={pick}
      >
        {manage && shown.length > 0 && (
          <div className="flex min-h-8 items-center gap-3 px-4 text-sm">
            <PickAll aria-label="Select everyone" />
            <span role="status" className="text-muted-fg">
              {chosen.length ? `${chosen.length} selected` : "Select people to end their time"}
            </span>
          </div>
        )}
        {chosen.length > 0 && (
          <EndTime
            count={chosen.length}
            busy={busy}
            onDay={(day) =>
              void change(() =>
                changeOrg({ data: { organizationId: org.id, do: "end", ids: chosen, day } }),
              ).then((done) => done && setPicked([]))
            }
            onRemove={() =>
              void change(() =>
                changeOrg({ data: { organizationId: org.id, do: "remove", ids: chosen } }),
              ).then((done) => done && setPicked([]))
            }
            onProblem={setProblem}
          />
        )}
        <FieldError className="text-sm">{problem}</FieldError>
        {people.length ? (
          <ul className="divide-y rounded-xl bg-card">
            {people.map((person) => {
              const role = roleOf(person.role);
              const editable = changeable(person);
              return (
                <li key={person.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
                  {editable && (
                    <PickBox value={person.userId} aria-label={`Select ${person.user.name}`} />
                  )}
                  <UserAvatar
                    name={person.user.name}
                    online={online.includes(person.userId)}
                    dotClassName="ring-card"
                  />
                  <div className="grid min-w-0 flex-1 text-sm">
                    <span className="truncate">{person.user.name}</span>
                    <Details className="text-muted-fg">
                      <span className="truncate">{person.user.email}</span>
                      {person.own && <span>Their own account</span>}
                      {person.endsAt && (
                        <span>
                          Until{" "}
                          {lastDay(person.endsAt).toLocaleDateString("en-US", { timeZone: "UTC" })}
                        </span>
                      )}
                    </Details>
                  </div>
                  {editable ? (
                    <RoleSelect
                      label="Role"
                      value={role}
                      onChange={(next) => void changeRole(person, next)}
                    />
                  ) : (
                    <span className="text-sm text-muted-fg">{ORG_ROLE_NAMES[role]}</span>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-muted-fg">No matches</p>
        )}
      </PickList>
    </Section>
  );
}

const people = (count: number) => (count === 1 ? "1 person" : `${count} people`);

function EndTime({
  count,
  busy,
  onDay,
  onRemove,
  onProblem,
}: {
  count: number;
  busy: boolean;
  onDay: (day: string | null) => void;
  onRemove: () => void;
  onProblem: (problem: string) => void;
}) {
  const [day, setDay] = useState<string | null>(null);
  return (
    <form
      className="flex flex-wrap items-end gap-2 rounded-xl bg-card p-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (day) onDay(day);
        else onProblem("Pick a day.");
      }}
    >
      <LabeledField label="Last day" htmlFor="last-day" className="w-40">
        <DatePicker
          id="last-day"
          min={new Date().toISOString().slice(0, 10)}
          className="h-8 text-sm"
          value={day}
          onValueChange={setDay}
        />
      </LabeledField>
      <Button type="submit" size="lg" variant="secondary" disabled={busy}>
        Set End Date
      </Button>
      <Button size="lg" variant="ghost" disabled={busy} onClick={() => onDay(null)}>
        No End Date
      </Button>
      <Button
        size="lg"
        variant="destructive"
        className="ml-auto"
        disabled={busy}
        confirm={{
          title: `Remove ${people(count)}?`,
          description: `They lose access to the organization now, and are signed out. Accounts that the organization made are deleted after ${GRACE_DAYS} days, unless they become personal ones. Someone's own account stays theirs. What they made in teams stays in the teams.`,
          action: "Remove",
        }}
        onClick={onRemove}
      >
        Remove…
      </Button>
    </form>
  );
}

/** People whose time ended and whose account isn't personal or deleted yet. */
export function Leaving({
  organizationId,
  leaving,
}: {
  organizationId: string;
  leaving: { userId: string; email: string; deleteAt: string }[];
}) {
  const { change, busy, problem } = useChange();
  if (!leaving.length) return null;
  return (
    <Section title="Leaving">
      <FieldError className="text-sm">{problem}</FieldError>
      <ul className="divide-y rounded-xl bg-card">
        {leaving.map(({ userId, email, deleteAt }) => (
          <li key={userId} className="flex items-center gap-3 px-4 py-2.5 text-sm">
            <div className="grid min-w-0 flex-1">
              <span className="truncate">{email}</span>
              <span className="text-muted-fg">
                Deleted on <LocalDate date={deleteAt} />
              </span>
            </div>
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() =>
                void change(() => changeOrg({ data: { organizationId, do: "put-back", userId } }))
              }
            >
              Put Back
            </Button>
          </li>
        ))}
      </ul>
    </Section>
  );
}

export function Requests({
  organizationId,
  me,
  requests,
}: {
  organizationId: string;
  me: string;
  requests: { userId: string; name: string; email: string; requestedAt: string }[];
}) {
  const { change, busy, problem } = useChange();
  if (!requests.length) return null;
  const answer = (userId: string, what: "approve" | "refuse") =>
    void change(() => changeOrg({ data: { organizationId, do: what, userId } }));
  return (
    <Section title="Requests to keep an account">
      <FieldError className="text-sm">{problem}</FieldError>
      <ul className="divide-y rounded-xl bg-card">
        {requests.map(({ userId, name, email, requestedAt }) => (
          <li key={userId} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm">
            <div className="grid min-w-0 flex-1">
              <span className="truncate">{name}</span>
              <Details className="text-muted-fg">
                <span className="truncate">{email}</span>
                <span>
                  Asked on <LocalDate date={requestedAt} />
                </span>
              </Details>
            </div>
            {userId === me ? (
              <span className="text-muted-fg">Someone else has to answer</span>
            ) : (
              <>
                <Button
                  size="lg"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => answer(userId, "refuse")}
                >
                  Refuse
                </Button>
                <Button size="lg" disabled={busy} onClick={() => answer(userId, "approve")}>
                  Approve
                </Button>
              </>
            )}
          </li>
        ))}
      </ul>
    </Section>
  );
}
