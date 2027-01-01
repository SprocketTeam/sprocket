import { FieldError } from "@sprocket/ui/chrome/field";
import { ORG_ROLE_NAMES, type OrgRole } from "@sprocket/course";
import { Button } from "@sprocket/ui/chrome/button";
import { Textarea } from "@sprocket/ui/chrome/textarea";
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { useSite } from "#lib/site.ts";
import { CopyButton } from "#lib/ui/CopyButton.tsx";
import { LabeledField } from "#lib/ui/LabeledField.tsx";
import { changeOrg } from "#lib/organizations/actions.ts";
import { UsernameField } from "#lib/people/UsernameField.tsx";
import { authClient, errorOf } from "../client.ts";
import { tidyUsername, usernameProblem } from "../username.ts";
import { roleOf, type Organization } from "../org.ts";
import { Section } from "../Section.tsx";
import { RoleSelect } from "./RoleSelect.tsx";

const MOST = 50;

export function Invitations({ org, owner }: { org: Organization; owner: boolean }) {
  const router = useRouter();
  const { origin } = useSite();
  const [username, setUsername] = useState("");
  const [emails, setEmails] = useState("");
  const [role, setRole] = useState<OrgRole>("member");
  const [problems, setProblems] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const pending = org.invitations.filter((invite) => invite.status === "pending");

  async function invite() {
    const typed = [...new Set(emails.split(/[\s,;]+/).filter(Boolean))];
    const name = tidyUsername(username);
    if (!typed.length && !name) return setProblems(["Enter a username or an email."]);
    const badName = name && usernameProblem(name);
    if (badName) return setProblems([badName]);
    if (typed.length > MOST) return setProblems([`Invite at most ${MOST} people at a time.`]);
    setProblems([]);
    setBusy(true);
    const wrong: { email: string; problem: string }[] = [];
    let notFound: string | undefined;
    if (name)
      await changeOrg({
        data: { organizationId: org.id, do: "invite", username: name, role },
      }).then(
        () => setUsername(""),
        (error: unknown) => (notFound = errorOf(error, "Couldn't invite them.")),
      );
    for (const email of typed) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        wrong.push({ email, problem: "This isn't an email address." });
        continue;
      }
      const { error } = await authClient.organization
        .inviteMember({ email, role, organizationId: org.id })
        .catch(() => ({ error: { message: undefined } }));
      if (error) wrong.push({ email, problem: error.message ?? "Couldn't invite them." });
    }
    // What didn't work stays, to fix and send again.
    setEmails(wrong.map(({ email }) => email).join("\n"));
    setProblems([
      ...(notFound ? [notFound] : []),
      ...wrong.map(({ email, problem }) => `${email}: ${problem}`),
    ]);
    await router.invalidate();
    setBusy(false);
  }

  async function cancel(id: string) {
    setProblems([]);
    await changeOrg({ data: { organizationId: org.id, do: "cancel-invite", id } }).catch(
      (error: unknown) => setProblems([errorOf(error, "Couldn't cancel the invitation.")]),
    );
    await router.invalidate();
  }

  return (
    <div className="grid gap-8">
      <Section
        title="Invite existing accounts"
        description="For people with a Sprocket account of their own. Send each one the link of their invitation. They join with the account or the email you enter here."
      >
        <form
          className="grid gap-3 rounded-xl bg-card p-4"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void invite();
          }}
        >
          <LabeledField label="Username" htmlFor="invite-username">
            <UsernameField
              id="invite-username"
              scope={{ for: "organization", id: org.id }}
              value={username}
              onChange={setUsername}
            />
          </LabeledField>
          <LabeledField label="Emails" htmlFor="invite-emails" description="One on each line.">
            <Textarea
              id="invite-emails"
              className="min-h-20 text-sm"
              autoCapitalize="none"
              spellCheck={false}
              value={emails}
              onChange={(event) => setEmails(event.target.value)}
            />
          </LabeledField>
          <div className="flex items-end gap-2">
            <LabeledField label="Role" htmlFor="invite-role" className="w-28">
              <RoleSelect id="invite-role" value={role} allowOwner={owner} onChange={setRole} />
            </LabeledField>
            <Button type="submit" size="lg" disabled={busy}>
              Invite
            </Button>
          </div>
          {problems.map((problem) => (
            <FieldError key={problem} className="text-sm">
              {problem}
            </FieldError>
          ))}
        </form>
      </Section>
      <Section title="Waiting to join">
        <div className="rounded-xl bg-card">
          {pending.length === 0 ? (
            <p className="p-4 text-sm text-muted-fg">No invitations</p>
          ) : (
            <ul className="divide-y">
              {pending.map((invite) => (
                <li key={invite.id} className="flex items-center gap-3 px-4 py-2.5">
                  <div className="grid min-w-0 flex-1 text-sm">
                    <span className="truncate">
                      {invite.email ?? invite.username ?? "Unavailable account"}
                    </span>
                    <span className="text-muted-fg">
                      {ORG_ROLE_NAMES[roleOf(invite.role)]}, until{" "}
                      {new Date(invite.expiresAt).toLocaleDateString()}
                    </span>
                  </div>
                  <CopyButton text={`${origin}/invite/${invite.id}`} label="Copy Link" />
                  <Button variant="ghost" onClick={() => void cancel(invite.id)}>
                    Cancel
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Section>
    </div>
  );
}
