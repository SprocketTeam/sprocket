import { FieldError } from "@sprocket/ui/chrome/field";
import { Badge } from "@sprocket/ui/chrome/badge";
import { Button } from "@sprocket/ui/chrome/button";
import { Input } from "@sprocket/ui/chrome/input";
import { useState } from "react";
import { LabeledField } from "#lib/ui/LabeledField.tsx";
import { callAccount, errorOf } from "../client.ts";
import { validEmail } from "../signin/flow.ts";

export function Email({
  email,
  verified,
  managedBy,
}: {
  email: string;
  verified: boolean;
  /** The organization that the email belongs to, so it can't change here. */
  managedBy: string | null;
}) {
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [editing, setEditing] = useState(false);
  const [next, setNext] = useState("");
  /** The new address that has a link. */
  const [asked, setAsked] = useState<string>();
  const [problem, setProblem] = useState<string>();

  async function run(path: string, body: object, done: () => void) {
    setBusy(true);
    setProblem(undefined);
    try {
      await callAccount(path, body);
      done();
    } catch (error) {
      setProblem(errorOf(error, "Couldn't send the email."));
    } finally {
      setBusy(false);
    }
  }

  function close() {
    setEditing(false);
    setNext("");
    setProblem(undefined);
  }

  function change() {
    const to = next.trim();
    if (!validEmail(to)) return setProblem("Enter an email address.");
    void run("/email/change", { email: to }, () => {
      setAsked(to);
      close();
    });
  }

  return (
    <div className="grid gap-3 p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="grid min-w-0 gap-0.5">
          <span className="font-medium">Email</span>
          <span className="wrap-anywhere text-muted-fg">{email}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {verified ? (
            <Badge variant="secondary">Verified</Badge>
          ) : (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => void run("/email/send-link", {}, () => setSent(true))}
            >
              {sent ? "Send Again" : "Verify Email"}
            </Button>
          )}
          {!managedBy && !editing && (
            <Button variant="outline" onClick={() => setEditing(true)}>
              Change Email
            </Button>
          )}
        </div>
      </div>
      {!verified && (
        <p className="text-muted-fg" role="status">
          {sent
            ? "We sent you a link. It works for a day. If it isn't there, check your spam folder."
            : "Verify it to share projects."}
        </p>
      )}
      {managedBy && <p className="text-muted-fg">{managedBy} manages this email</p>}
      {asked && !editing && (
        <p className="wrap-anywhere text-muted-fg" role="status">
          We sent a link to {asked}. Open it where you're signed in to change your email. It works
          for a day. If it isn't there, check your spam folder.
        </p>
      )}
      {editing && (
        <form
          className="grid gap-3"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            change();
          }}
        >
          <LabeledField label="New email" htmlFor="new-email">
            <Input
              id="new-email"
              type="email"
              autoComplete="email"
              autoFocus
              maxLength={320}
              className="h-8 text-sm"
              value={next}
              onChange={(event) => setNext(event.target.value)}
            />
          </LabeledField>
          <div className="flex gap-2">
            <Button type="submit" disabled={busy}>
              Send Link
            </Button>
            <Button variant="ghost" onClick={close}>
              Cancel
            </Button>
          </div>
        </form>
      )}
      <FieldError className="text-sm">{problem}</FieldError>
    </div>
  );
}
