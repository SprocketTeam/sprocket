import { Button } from "@sprocket/ui/chrome/button";
import { FieldError } from "@sprocket/ui/chrome/field";
import { Input } from "@sprocket/ui/chrome/input";
import { RiCheckLine } from "@remixicon/react";
import { useState } from "react";
import { changeOrg } from "#lib/organizations/actions.ts";
import { GRACE_DAYS, type Approvers, type Leaving } from "#lib/organizations/managed.ts";
import { useChange } from "#lib/teams/useChange.ts";
import { Choices } from "#lib/ui/Choices.tsx";
import { LabeledCheckbox } from "#lib/ui/LabeledCheckbox.tsx";
import { LabeledField } from "#lib/ui/LabeledField.tsx";
import { Section } from "../Section.tsx";
import { CopyRow } from "./CopyRow.tsx";

const LEAVING: { id: Leaving; name: string }[] = [
  { id: "allowed", name: "Yes" },
  { id: "request", name: "With Approval" },
  { id: "off", name: "No" },
];
const APPROVERS: { id: Approvers; name: string }[] = [
  { id: "admins", name: "Admins" },
  { id: "instructors", name: "Admins and Instructors" },
];

const MEANS: Record<Leaving, string> = {
  allowed: `When someone's time ends, they have ${GRACE_DAYS} days to make their account a personal one.`,
  request: `The same, after someone here approves it. Without a yes, the account is deleted after ${GRACE_DAYS} days.`,
  off: `Accounts are deleted ${GRACE_DAYS} days after someone's time ends. People can download their own projects until then.`,
};

interface Rules {
  leaving: Leaving;
  leavingBy: Approvers;
  memberTeams: boolean;
  usernameSignIn: boolean;
}

/** What happens to accounts and teams (ADR 0109). Each choice saves at once. */
export function LeavingRules({ organizationId, rules }: { organizationId: string; rules: Rules }) {
  const { change, busy, problem } = useChange();
  const save = (next: Partial<Rules>) => {
    if (!busy)
      void change(() => changeOrg({ data: { organizationId, do: "rules", ...rules, ...next } }));
  };
  return (
    <Section title="Members' accounts and teams">
      <div className="grid gap-4 rounded-xl bg-card p-4 text-sm">
        <div className="grid gap-2">
          <span className="font-medium">When someone leaves, can they keep their account?</span>
          <Choices
            label="When someone leaves, can they keep their account?"
            options={LEAVING}
            picked={rules.leaving}
            onPick={(leaving) => save({ leaving })}
          />
          <p className="text-muted-fg">
            {MEANS[rules.leaving]} Someone who joined with an account of their own always keeps it.
          </p>
        </div>
        {rules.leaving === "request" && (
          <div className="grid gap-2">
            <span className="font-medium">Who sees and answers requests</span>
            <Choices
              label="Who sees and answers requests"
              options={APPROVERS}
              picked={rules.leavingBy}
              onPick={(leavingBy) => save({ leavingBy })}
            />
          </div>
        )}
        <LabeledCheckbox
          label="Members can make teams with other people in the organization"
          checked={rules.memberTeams}
          onChange={(memberTeams) => save({ memberTeams })}
        />
        <LabeledCheckbox
          label="Everyone here can sign in with a username, if they turn it on"
          checked={rules.usernameSignIn}
          onChange={(usernameSignIn) => save({ usernameSignIn })}
        />
        <FieldError className="text-sm">{problem}</FieldError>
      </div>
    </Section>
  );
}

/** For creating accounts. An organization with single sign-on proves its domain there. */
export function Domain({
  organizationId,
  domain,
  suggested,
}: {
  organizationId: string;
  domain: { domain: string; record: string; token: string; verified: boolean } | null;
  suggested: string | null;
}) {
  const { change, busy, problem } = useChange();
  const [typed, setTyped] = useState(suggested ?? "");
  const run = (what: "check-domain" | "drop-domain") =>
    void change(() => changeOrg({ data: { organizationId, do: what } }));
  return (
    <Section title="Domain" description="Verify it to create accounts on it.">
      <div className="grid gap-3 rounded-xl bg-card p-4 text-sm">
        {domain?.verified ? (
          <p className="flex items-center gap-2">
            <RiCheckLine className="size-4" />
            {domain.domain} is verified.
          </p>
        ) : domain ? (
          <>
            <p>
              To prove the organization owns {domain.domain}, add this TXT record to its DNS, then
              check.
            </p>
            <CopyRow label="Name" value={domain.record} />
            <CopyRow label="Value" value={domain.token} />
          </>
        ) : (
          <form
            className="flex items-end gap-2"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              void change(() =>
                changeOrg({ data: { organizationId, do: "claim-domain", domain: typed } }),
              );
            }}
          >
            <LabeledField label="Email domain" htmlFor="claim-domain">
              <Input
                id="claim-domain"
                className="h-8 text-sm"
                placeholder="example.org"
                value={typed}
                onChange={(event) => setTyped(event.target.value)}
              />
            </LabeledField>
            <Button type="submit" size="lg" variant="outline" disabled={busy}>
              Continue
            </Button>
          </form>
        )}
        <FieldError className="text-sm">{problem}</FieldError>
        {domain && (
          <div className="flex gap-2">
            {!domain.verified && (
              <Button
                size="lg"
                variant="outline"
                disabled={busy}
                onClick={() => run("check-domain")}
              >
                Check Domain
              </Button>
            )}
            <Button
              size="lg"
              variant="ghost"
              disabled={busy}
              confirm={{
                title: `Remove ${domain.domain}?`,
                description:
                  "You can't create accounts on it until you verify it again. Accounts that are there stay.",
                action: "Remove",
              }}
              onClick={() => run("drop-domain")}
            >
              Remove Domain…
            </Button>
          </div>
        )}
      </div>
    </Section>
  );
}
