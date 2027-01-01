import { PasswordInput } from "@sprocket/ui/chrome/password-input";
import { Button } from "@sprocket/ui/chrome/button";
import { FieldError } from "@sprocket/ui/chrome/field";
import { Input } from "@sprocket/ui/chrome/input";
import { useState } from "react";
import { BirthMonth } from "#lib/account/BirthMonth.tsx";
import { bornIn, confirmFirst } from "#lib/account/client.ts";
import { PageError } from "#lib/pageError.ts";
import { useChange } from "#lib/teams/useChange.ts";
import { LabeledCheckbox } from "#lib/ui/LabeledCheckbox.tsx";
import { CodeInput } from "#lib/ui/CodeInput.tsx";
import { LabeledField } from "#lib/ui/LabeledField.tsx";
import { becomePersonal, changeKeep, NOT_FRESH } from "./actions.ts";

/** It says nothing about what each answer does, like the one for signing up. */
export function AgeForm() {
  const { change, busy, problem, setProblem } = useChange();
  const [born, setBorn] = useState({ month: "", year: "" });
  async function save() {
    const when = bornIn(born.month, born.year);
    if (!when) return setProblem("Enter the month and year you were born.");
    await change(() => changeKeep({ data: { do: "age", ...when } }));
  }
  return (
    <form
      className="grid max-w-xs gap-3"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <fieldset>
        <legend className="mb-2 font-medium">When were you born?</legend>
        <BirthMonth
          month={born.month}
          year={born.year}
          onChange={(next) => setBorn((now) => ({ ...now, ...next }))}
        />
      </fieldset>
      <FieldError className="text-sm">{problem}</FieldError>
      <div>
        <Button type="submit" size="lg" disabled={busy}>
          Continue
        </Button>
      </div>
    </form>
  );
}

/** Only for someone who is 13 or older: the server refuses it for anyone else. */
export function OwnEmail({ again = false }: { again?: boolean }) {
  const { change, busy, problem } = useChange();
  const [open, setOpen] = useState(!again);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sentTo, setSentTo] = useState<string>();
  if (!open)
    return (
      <div>
        <Button variant="outline" size="lg" onClick={() => setOpen(true)}>
          Use Another Email
        </Button>
      </div>
    );
  const send = async () => {
    if (await change(() => changeKeep({ data: { do: "code", email } }))) setSentTo(email.trim());
  };
  const confirm = async () => {
    if (await change(() => changeKeep({ data: { do: "confirm", code } }))) {
      setSentTo(undefined);
      setOpen(!again);
    }
  };
  return (
    <form
      className="grid max-w-sm gap-3"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void (sentTo ? confirm() : send());
      }}
    >
      {sentTo ? (
        <LabeledField
          label="Code"
          htmlFor="keep-code"
          description={`We sent it to ${sentTo}. It works for an hour.`}
        >
          <CodeInput id="keep-code" autoFocus value={code} onChange={setCode} />
        </LabeledField>
      ) : (
        <LabeledField
          label="Your own email"
          htmlFor="keep-email"
          description="One that doesn't belong to the organization. You sign in with it later."
        >
          <Input
            id="keep-email"
            type="email"
            autoComplete="email"
            className="h-8 text-sm"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </LabeledField>
      )}
      <FieldError className="text-sm">{problem}</FieldError>
      <div className="flex gap-2">
        <Button type="submit" size="lg" disabled={busy}>
          {sentTo ? "Confirm" : "Send Code"}
        </Button>
        {sentTo && (
          <Button size="lg" variant="ghost" disabled={busy} onClick={() => setSentTo(undefined)}>
            Use Another Email
          </Button>
        )}
      </div>
    </form>
  );
}

export function FinishForm({ email, passkeys }: { email: string; passkeys: string[] }) {
  const { busy, change, problem, setProblem } = useChange();
  const [password, setPassword] = useState("");
  const [onlyPasskey, setOnlyPasskey] = useState(false);
  async function finish() {
    if (!onlyPasskey && password.length < 8)
      return setProblem("Use at least 8 characters for the password.");
    await change(async () => {
      try {
        await becomePersonal({ data: { password: onlyPasskey ? null : password } });
      } catch (error) {
        if (error instanceof PageError && error.status === NOT_FRESH) return confirmFirst();
        throw error;
      }
      location.assign("/signin?next=/dashboard/account");
    });
  }
  return (
    <form
      className="grid gap-3"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void finish();
      }}
    >
      <p>
        From then on, you sign in with {email}. The organization's sign-in, the old password, and
        connected Google and GitHub accounts stop working for this account, and you're signed out
        everywhere.
        {passkeys.length > 0 &&
          ` These passkeys stay: ${new Intl.ListFormat("en-US").format(passkeys)}. Remove any that isn't yours first.`}
      </p>
      {!onlyPasskey && (
        <LabeledField label="New password" htmlFor="keep-password" className="max-w-sm">
          <PasswordInput
            id="keep-password"
            autoComplete="new-password"
            className="h-8 text-sm"
            value={password}
            onValueChange={(value) => setPassword(value)}
          />
        </LabeledField>
      )}
      {passkeys.length > 0 && (
        <LabeledCheckbox
          label="Sign in only with a passkey"
          checked={onlyPasskey}
          onChange={setOnlyPasskey}
        />
      )}
      <FieldError className="text-sm">{problem}</FieldError>
      <div>
        <Button type="submit" size="lg" disabled={busy}>
          Make Personal
        </Button>
      </div>
    </form>
  );
}
