import { Input } from "@sprocket/ui/chrome/input";
import { useState } from "react";
import { LabeledField } from "#lib/ui/LabeledField.tsx";
import { Card } from "../Card.tsx";
import { callAccount } from "../client.ts";
import { validEmail, type Flow } from "./flow.ts";
import { LinkButton, StepForm } from "./StepForm.tsx";

export function ForgotStep({ flow }: { flow: Flow }) {
  const { fields, go } = flow;
  const [sent, setSent] = useState(false);
  const back = () => go(flow.data.confirm ? "confirm" : "email");

  // A username can't get mail.
  const [email, setEmail] = useState(validEmail(fields.email) ? fields.email : "");

  const submit = async () => {
    if (!validEmail(email)) return "Enter an email address.";
    await callAccount("/password/forgot", { email });
    setSent(true);
  };

  if (sent)
    return (
      <Card
        title="Check your email"
        description={`If ${email.trim()} has an account with a password, we sent it a link to set a new one. The link works for an hour. If it isn't there, check your spam folder.`}
      >
        <div>
          <LinkButton onClick={back}>Back to sign in</LinkButton>
        </div>
      </Card>
    );
  return (
    <Card title="Reset Password" description="We'll email you a link to set a new password.">
      <StepForm
        submit="Send Link"
        busy={flow.busy}
        problem={flow.problem}
        onSubmit={() => void flow.run(submit)}
        other={<LinkButton onClick={back}>Back</LinkButton>}
      >
        <LabeledField label="Email" htmlFor="forgot-email">
          <Input
            id="forgot-email"
            name="email"
            type="email"
            autoComplete="username"
            autoFocus
            className="h-8 text-sm"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </LabeledField>
      </StepForm>
    </Card>
  );
}
