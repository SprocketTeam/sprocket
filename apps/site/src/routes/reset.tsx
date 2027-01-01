import { PasswordInput } from "@sprocket/ui/chrome/password-input";
import { Button } from "@sprocket/ui/chrome/button";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Card } from "#lib/account/Card.tsx";
import { callAccount, errorOf } from "#lib/account/client.ts";
import { useLinkSecret } from "#lib/account/useLinkSecret.ts";
import { pageHead } from "#lib/head.ts";
import { loadLinkOrganization } from "#lib/organizations/actions.ts";
import { MadeNotice } from "#lib/organizations/MadeNotice.tsx";
import { ButtonLink } from "#lib/ui/ButtonLink.tsx";
import { LabeledField } from "#lib/ui/LabeledField.tsx";

export const Route = createFileRoute("/reset")({
  head: () => ({
    meta: [...pageHead("Set a New Password").meta, { name: "referrer", content: "no-referrer" }],
  }),
  component: Reset,
});

function Reset() {
  const token = useLinkSecret();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [done, setDone] = useState(false);

  // An organization's new accounts get their first password here, so they hear who manages them first.
  const [organization, setOrganization] = useState<string | null>(null);
  useEffect(() => {
    if (token)
      loadLinkOrganization({ data: token }).then(setOrganization, () => setOrganization(null));
  }, [token]);

  async function save() {
    if (password.length < 8) return setProblem("Use at least 8 characters for the password.");
    setBusy(true);
    setProblem(undefined);
    try {
      await callAccount("/password/reset", { token, password });
      setDone(true);
    } catch (error) {
      setProblem(errorOf(error, "Couldn't save your password."));
    } finally {
      setBusy(false);
    }
  }

  if (done)
    return (
      <Card title="Password changed" description="You're signed out everywhere.">
        <div>
          <ButtonLink to="/signin">Sign In</ButtonLink>
        </div>
      </Card>
    );
  if (token === "")
    return (
      <Card title="This link isn't complete" description="Open the link from the email again.">
        <div>
          <ButtonLink to="/signin">Sign In</ButtonLink>
        </div>
      </Card>
    );
  return (
    <Card title={organization ? "Set a Password" : "Set a New Password"} problem={problem}>
      {organization && <MadeNotice organization={organization} />}
      <form
        className="grid gap-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <LabeledField label="New password" htmlFor="new-password">
          <PasswordInput
            id="new-password"
            autoComplete="new-password"
            autoFocus
            className="h-8 text-sm"
            value={password}
            onValueChange={(value) => setPassword(value)}
          />
        </LabeledField>
        <div className="flex justify-end">
          <Button
            type="submit"
            size="lg"
            disabled={busy}
            disabledWhy={!token ? "This link is incomplete" : undefined}
          >
            Save Password
          </Button>
        </div>
      </form>
    </Card>
  );
}
