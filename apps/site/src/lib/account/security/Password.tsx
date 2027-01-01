import { PasswordInput } from "@sprocket/ui/chrome/password-input";
import { FieldError } from "@sprocket/ui/chrome/field";
import { Button } from "@sprocket/ui/chrome/button";
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { LabeledField } from "#lib/ui/LabeledField.tsx";
import { authClient, callAccount, errorOf, problemOf } from "../client.ts";

export function Password({
  email,
  accountId,
  removable,
}: {
  email: string;
  /** The password's, if there is one. */
  accountId: string | null;
  removable: boolean;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();

  function close() {
    setEditing(false);
    setCurrent("");
    setNext("");
    setProblem(undefined);
  }

  async function save() {
    if (next.length < 8) return setProblem("Use at least 8 characters for the password.");
    setBusy(true);
    setProblem(undefined);
    try {
      if (accountId) {
        const { error } = await authClient.changePassword({
          currentPassword: current,
          newPassword: next,
          revokeOtherSessions: true,
        });
        if (error) throw new Error(problemOf(error, "Couldn't change your password."));
      } else await callAccount("/password/add", { newPassword: next });
      close();
      await router.invalidate();
    } catch (error) {
      setProblem(errorOf(error, "Couldn't save your password."));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!accountId) return;
    const { error } = await authClient.unlinkAccount({ accountId });
    if (error) setProblem(problemOf(error, "Couldn't remove your password."));
    else await router.invalidate();
  }

  return (
    <div className="grid gap-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium">Password</span>
        {!editing && (
          <div className="flex gap-2">
            {accountId && removable && (
              <Button
                variant="ghost"
                confirm={{
                  title: "Remove your password?",
                  description: "You can still sign in the other ways.",
                  action: "Remove Password",
                }}
                onClick={() => void remove()}
              >
                Remove
              </Button>
            )}
            <Button variant="outline" onClick={() => setEditing(true)}>
              {accountId ? "Change Password" : "Add Password"}
            </Button>
          </div>
        )}
      </div>
      {editing && (
        <form
          className="grid gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <input hidden readOnly type="email" autoComplete="username" value={email} />
          <div className="grid gap-3 sm:grid-cols-2">
            {accountId && (
              <LabeledField label="Current password" htmlFor="current-password">
                <PasswordInput
                  id="current-password"
                  autoComplete="current-password"
                  className="h-8 text-sm"
                  value={current}
                  onValueChange={(value) => setCurrent(value)}
                />
              </LabeledField>
            )}
            <LabeledField label="New password" htmlFor="new-password">
              <PasswordInput
                id="new-password"
                autoComplete="new-password"
                className="h-8 text-sm"
                value={next}
                onValueChange={(value) => setNext(value)}
              />
            </LabeledField>
          </div>
          {accountId && <p className="text-sm text-muted-fg">Your other devices are signed out.</p>}
          <div className="flex gap-2">
            <Button type="submit" disabled={busy}>
              Save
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
