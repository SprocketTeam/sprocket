import { Input } from "@sprocket/ui/chrome/input";
import { useState } from "react";
import { LabeledField } from "#lib/ui/LabeledField.tsx";
import { ButtonAnchor } from "#lib/ui/ButtonLink.tsx";
import { Card } from "../Card.tsx";
import { callAccount } from "../client.ts";
import { validEmail, type Flow } from "./flow.ts";
import { LinkButton, StepForm } from "./StepForm.tsx";

const WHY = {
  closed: {
    title: "New accounts are paused",
    description:
      "Leave your email, and we'll let you know when you can create an account. You can use Sprocket Studio without one until then.",
    joined: "when accounts are open again",
  },
  full: {
    title: "Sprocket is full right now",
    description:
      "Leave your email, and we'll let you know when you can create an account. You can use Sprocket Studio without one until then.",
    joined: "when there's room",
  },
};

export function WaitlistStep({
  flow,
  why,
  onInvited,
}: {
  flow: Flow;
  why: keyof typeof WHY;
  onInvited: () => void;
}) {
  const { fields, set } = flow;
  const [joined, setJoined] = useState(false);

  const submit = async () => {
    if (!validEmail(fields.email)) return "Enter an email address.";
    await callAccount("/waitlist/join", { email: fields.email });
    setJoined(true);
  };

  if (joined)
    return (
      <Card
        title="You're on the waitlist"
        description={`We'll email ${fields.email.trim()} ${WHY[why].joined}. You can use Sprocket Studio without an account until then.`}
      >
        <div>
          <ButtonAnchor href={flow.data.next}>OK</ButtonAnchor>
        </div>
      </Card>
    );
  return (
    <Card title={WHY[why].title} description={WHY[why].description}>
      <StepForm
        submit="Notify Me"
        busy={flow.busy}
        problem={flow.problem}
        onSubmit={() => void flow.run(submit)}
        other={<LinkButton onClick={() => flow.go("email")}>I have an account</LinkButton>}
        after={why === "full" && <LinkButton onClick={onInvited}>I was invited</LinkButton>}
      >
        <LabeledField label="Email" htmlFor="waitlist-email">
          <Input
            id="waitlist-email"
            type="email"
            autoComplete="email"
            autoFocus
            className="h-8 text-sm"
            value={fields.email}
            onChange={(event) => set({ email: event.target.value })}
          />
        </LabeledField>
      </StepForm>
    </Card>
  );
}
