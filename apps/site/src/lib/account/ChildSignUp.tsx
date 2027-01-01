import { PasswordInput } from "@sprocket/ui/chrome/password-input";
import { Input } from "@sprocket/ui/chrome/input";
import { useState } from "react";
import { ButtonAnchor } from "#lib/ui/ButtonLink.tsx";
import { LabeledField } from "#lib/ui/LabeledField.tsx";
import { Card } from "./Card.tsx";
import { callAccount, errorOf } from "./client.ts";
import { LinkButton, StepForm } from "./signin/StepForm.tsx";
import { Overview } from "#lib/legal/Overview.tsx";
import { TermsLinks } from "./signin/TermsLinks.tsx";
import { MAX_USERNAME, tidyUsername, usernameProblem } from "./username.ts";

/** Under 13 (ADR 0079): a parent or guardian allows the account by email. */
export function ChildSignUp({ onHaveAccount }: { onHaveAccount: () => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [problem, setProblem] = useState<string>();

  async function ask() {
    const wrong = usernameProblem(username);
    setProblem(wrong);
    if (wrong) return;
    setBusy(true);
    try {
      await callAccount("/child/request", { username: tidyUsername(username), password, email });
      setSent(true);
    } catch (error) {
      setProblem(errorOf(error, "Couldn't send the email."));
    } finally {
      setBusy(false);
    }
  }

  if (sent)
    return (
      <Card
        title="Ask them to check their email"
        description={`We sent an email to ${email.trim()}. When they allow your account, you can sign in as ${tidyUsername(username)}. You can use Sprocket now, and your projects stay on this device.`}
      >
        <Overview reader="younger" />
        <div>
          <ButtonAnchor href="/start">OK</ButtonAnchor>
        </div>
      </Card>
    );
  return (
    <Card
      title="Create Account"
      description="A parent or guardian needs to allow your account. We'll email them."
    >
      <StepForm
        submit="Send Email"
        busy={busy}
        problem={problem}
        onSubmit={() => void ask()}
        other={<LinkButton onClick={onHaveAccount}>I have an account</LinkButton>}
      >
        <LabeledField
          label="Username"
          htmlFor="child-username"
          description="Don't use your real name."
        >
          <Input
            id="child-username"
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={MAX_USERNAME}
            autoFocus
            className="h-8 text-sm"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
          />
        </LabeledField>
        <LabeledField label="Password" htmlFor="child-password">
          <PasswordInput
            id="child-password"
            autoComplete="new-password"
            className="h-8 text-sm"
            value={password}
            onValueChange={(value) => setPassword(value)}
          />
        </LabeledField>
        <LabeledField label="Parent's or guardian's email" htmlFor="parent-email">
          <Input
            id="parent-email"
            name="parent-email"
            type="email"
            autoComplete="off"
            className="h-8 text-sm"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </LabeledField>
        <p className="text-xs text-muted-fg">
          Your parent or guardian can read the <TermsLinks />.
        </p>
      </StepForm>
    </Card>
  );
}
