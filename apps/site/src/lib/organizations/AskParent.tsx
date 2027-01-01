import { PasswordInput } from "@sprocket/ui/chrome/password-input";
import { Alert, AlertDescription, AlertTitle } from "@sprocket/ui/chrome/alert";
import { Button } from "@sprocket/ui/chrome/button";
import { FieldError } from "@sprocket/ui/chrome/field";
import { Input } from "@sprocket/ui/chrome/input";
import { useState } from "react";
import { callAccount } from "#lib/account/client.ts";
import { useChange } from "#lib/teams/useChange.ts";
import { LabeledCheckbox } from "#lib/ui/LabeledCheckbox.tsx";
import { LabeledField } from "#lib/ui/LabeledField.tsx";

/** For someone under 13, who never gives an email of their own: a parent has to agree (ADRs 0079 and 0109). */
export function AskParent({
  asked,
  open,
  organization,
}: {
  /** The address that was asked, until there's an answer. */
  asked: string | null;
  /** Whether accounts for people under 13 are open. */
  open: boolean;
  organization: string;
}) {
  const { change, busy, problem } = useChange();
  const [again, setAgain] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isParents, setIsParents] = useState(false);

  if (!open)
    return (
      <p>
        A parent or guardian has to agree before you can keep this account, and we can't ask them
        yet. Download your data to keep what you made.
      </p>
    );
  if (asked && !again)
    return (
      <div className="grid gap-3">
        <p>
          We emailed {asked}. Your parent or guardian has to open that email and allow the account.
          After that, sign in with your username and the password you picked.
        </p>
        <div>
          <Button variant="outline" size="lg" onClick={() => setAgain(true)}>
            Ask Again
          </Button>
        </div>
      </div>
    );

  async function send() {
    const done = await change(() =>
      callAccount("/child/keep-account", { email, password, isParents }),
    );
    if (done) setAgain(false);
  }

  return (
    <form
      className="grid gap-4"
      noValidate
      // Enter would skip the question before it's sent.
      onSubmit={(event) => event.preventDefault()}
    >
      <Alert variant="destructive" className="p-4 text-sm">
        <AlertTitle>Use a parent's or guardian's email, not yours</AlertTitle>
        <AlertDescription className="text-sm">
          A parent or guardian has to agree before you can keep this account. If you enter an email
          of your own, the account will be suspended.
        </AlertDescription>
      </Alert>
      <LabeledField
        label="Parent's or guardian's email"
        htmlFor="keep-parent"
        className="max-w-sm"
        description={`They manage the account after that. ${organization} doesn't see this address.`}
      >
        <Input
          id="keep-parent"
          type="email"
          autoComplete="off"
          className="h-8 text-sm"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
      </LabeledField>
      <LabeledField
        label="New password for you"
        htmlFor="keep-child-password"
        className="max-w-sm"
        description="You sign in with your username and this password."
      >
        <PasswordInput
          id="keep-child-password"
          autoComplete="new-password"
          className="h-8 text-sm"
          value={password}
          onValueChange={(value) => setPassword(value)}
        />
      </LabeledField>
      <LabeledCheckbox
        label="This is my parent's or guardian's email, not mine"
        checked={isParents}
        onChange={setIsParents}
      />
      <FieldError className="text-sm">{problem}</FieldError>
      <div>
        <Button
          size="lg"
          disabled={busy}
          disabledWhy={
            !email.trim()
              ? "Enter a parent's or guardian's email first"
              : password.length < 8
                ? "Use at least 8 characters for the password"
                : !isParents
                  ? "Confirm that this is a parent's or guardian's email first"
                  : undefined
          }
          confirm={{
            destructive: false,
            title: "Is this a parent's or guardian's email?",
            description: `We'll email ${email.trim() || "them"} to ask. If it turns out to be your own email, the account will be suspended.`,
            action: "Send Email",
          }}
          onClick={() => void send()}
        >
          Ask Them…
        </Button>
      </div>
    </form>
  );
}
