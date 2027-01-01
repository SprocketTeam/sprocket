import { ORG_ROLE_NAMES, type OrgRole } from "@sprocket/course";
import { Button } from "@sprocket/ui/chrome/button";
import { FieldError } from "@sprocket/ui/chrome/field";
import { Textarea } from "@sprocket/ui/chrome/textarea";
import { useState } from "react";
import { makeAccounts, setupLink } from "#lib/organizations/actions.ts";
import { useChange } from "#lib/teams/useChange.ts";
import { CopyButton } from "#lib/ui/CopyButton.tsx";
import { LabeledField } from "#lib/ui/LabeledField.tsx";
import type { Organization } from "../org.ts";
import { Section } from "../Section.tsx";
import { RoleSelect } from "./RoleSelect.tsx";

type Made = Awaited<ReturnType<typeof makeAccounts>>;

/** Accounts on the organization's own domain, which it manages from the start (ADR 0109). */
export function CreateAccounts({ org, domains }: { org: Organization; domains: string[] }) {
  const { change, busy, problem, setProblem } = useChange();
  const [emails, setEmails] = useState("");
  const [role, setRole] = useState<OrgRole>("member");
  const [made, setMade] = useState<Made>([]);
  const list = new Intl.ListFormat("en-US", { type: "disjunction" }).format(
    domains.map((domain) => `@${domain}`),
  );

  async function create() {
    const typed = emails.split(/[\s,;]+/).filter(Boolean);
    if (!typed.length) return setProblem("Enter at least one email.");
    await change(async () => {
      const answers = await makeAccounts({
        data: { organizationId: org.id, emails: typed, role },
      });
      setMade((before) => [...answers, ...before]);
      setEmails(answers.flatMap(({ email, link }) => (link ? [] : [email])).join("\n"));
    });
  }

  if (!domains.length || org.status !== "approved")
    return (
      <Section title="Create accounts">
        <p className="text-sm text-muted-fg">
          {org.status === "approved"
            ? "Verify the organization's domain in Settings to create accounts on it."
            : "You can create accounts on your domain after the organization is approved."}
        </p>
      </Section>
    );
  const links = made.filter(({ link }) => link);
  return (
    <Section
      title="Create accounts"
      description={`For people with ${list} emails. The organization manages these accounts.`}
    >
      <form
        className="grid gap-3 rounded-xl bg-card p-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void create();
        }}
      >
        <LabeledField label="Emails" htmlFor="new-accounts" description="One on each line.">
          <Textarea
            id="new-accounts"
            className="min-h-20 text-sm"
            autoCapitalize="none"
            spellCheck={false}
            value={emails}
            onChange={(event) => setEmails(event.target.value)}
          />
        </LabeledField>
        <div className="flex items-end gap-2">
          <LabeledField label="Role" htmlFor="new-accounts-role" className="w-28">
            <RoleSelect id="new-accounts-role" value={role} onChange={setRole} />
          </LabeledField>
          <Button type="submit" size="lg" disabled={busy}>
            Create Accounts
          </Button>
        </div>
        <FieldError className="text-sm">{problem}</FieldError>
      </form>
      {made.length > 0 && (
        <div className="grid gap-2">
          {links.length > 0 && (
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm text-muted-fg">
                Give each person their link to set a password. It works once, for 7 days, and only
                shows here now.
              </p>
              {links.length > 1 && (
                <CopyButton
                  text={links.map(({ email, link }) => `${email}\t${link}`).join("\n")}
                  label="Copy All"
                />
              )}
            </div>
          )}
          <ul className="divide-y rounded-xl bg-card">
            {made.map(({ email, link, problem: why }, index) => (
              <li
                key={`${made.length - index}`}
                className="flex items-center gap-3 px-4 py-2.5 text-sm"
              >
                <div className="grid min-w-0 flex-1">
                  <span className="truncate">{email}</span>
                  {why && <span className="text-destructive">{why}</span>}
                </div>
                {link && <CopyButton text={link} label="Copy Link" />}
              </li>
            ))}
          </ul>
        </div>
      )}
      <NewLink org={org} />
    </Section>
  );
}

/** For someone who lost their link before they set a password. */
function NewLink({ org }: { org: Organization }) {
  const { change, busy, problem } = useChange();
  const [link, setLink] = useState<{ email: string; link: string }>();
  const waiting = org.members.filter((person) => person.noSignIn);
  if (!waiting.length) return null;
  return (
    <div className="grid gap-2">
      <h3 className="text-sm font-medium">Haven't set a password</h3>
      <FieldError className="text-sm">{problem}</FieldError>
      <ul className="divide-y rounded-xl bg-card">
        {waiting.map(({ userId, role, user: { email } }) => (
          <li key={userId} className="flex items-center gap-3 px-4 py-2.5 text-sm">
            <div className="grid min-w-0 flex-1">
              <span className="truncate">{email}</span>
              <span className="text-muted-fg">
                {ORG_ROLE_NAMES[role as OrgRole] ?? ORG_ROLE_NAMES.member}
              </span>
            </div>
            {link?.email === email ? (
              <CopyButton text={link.link} label="Copy Link" />
            ) : (
              <Button
                variant="ghost"
                disabled={busy}
                onClick={() =>
                  void change(async () => {
                    const made = await setupLink({ data: { organizationId: org.id, userId } });
                    setLink({ email, link: made.link });
                  })
                }
              >
                New Link
              </Button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
