import { PasswordInput } from "@sprocket/ui/chrome/password-input";
import { FieldError } from "@sprocket/ui/chrome/field";
import { Button } from "@sprocket/ui/chrome/button";
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { callAccount, errorOf } from "#lib/account/client.ts";
import { browserName } from "#lib/account/sections/browserName.ts";
import { LocalDate } from "#lib/account/sections/LocalDate.tsx";
import { Section } from "#lib/account/Section.tsx";
import { LabeledField } from "#lib/ui/LabeledField.tsx";

export function ChildSignIns({
  child,
}: {
  child: {
    id: string;
    username: string;
    sessions: { id: string; userAgent: string | null; createdAt: string; lastUsed: string }[];
  };
}) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<string>();
  const [problem, setProblem] = useState<string>();

  async function run(path: string, body: object, message: string) {
    setBusy(true);
    setSaved(undefined);
    setProblem(undefined);
    try {
      await callAccount(path, { id: child.id, ...body });
      setPassword("");
      setSaved(message);
      await router.invalidate();
    } catch (error) {
      setProblem(errorOf(error, "Couldn't save. Try again."));
    } finally {
      setBusy(false);
    }
  }

  const signOut = () => run("/children/sign-out", {}, "The account is signed out everywhere.");
  const save = () =>
    run(
      "/children/password",
      { password },
      "The new password works now, and the account is signed out everywhere.",
    );

  return (
    <>
      <Section
        title="Where they're signed in"
        actions={
          !!child.sessions.length && (
            <Button variant="outline" disabled={busy} onClick={() => void signOut()}>
              Sign Out Everywhere
            </Button>
          )
        }
      >
        {child.sessions.length ? (
          <ul className="divide-y rounded-xl bg-card">
            {child.sessions.map((session) => (
              <li key={session.id} className="grid px-4 py-3 text-sm">
                <span>{browserName(session.userAgent)}</span>
                <span className="text-muted-fg">
                  Since <LocalDate date={session.createdAt} />, last used{" "}
                  <LocalDate date={session.lastUsed} />
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-fg">Not signed in</p>
        )}
      </Section>
      <Section title="Password">
        <form
          className="grid gap-3 rounded-xl bg-card p-4"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <input hidden readOnly autoComplete="username" value={child.username} />
          <LabeledField label="New password" htmlFor="child-new-password" className="max-w-sm">
            <PasswordInput
              id="child-new-password"
              autoComplete="new-password"
              className="h-8 text-sm"
              value={password}
              onValueChange={(value) => setPassword(value)}
            />
          </LabeledField>
          <div>
            <Button type="submit" variant="outline" size="lg" disabled={busy}>
              Set Password
            </Button>
          </div>
        </form>
        {saved && (
          <p className="text-sm text-muted-fg" role="status">
            {saved}
          </p>
        )}
        <FieldError className="text-sm">{problem}</FieldError>
      </Section>
    </>
  );
}
