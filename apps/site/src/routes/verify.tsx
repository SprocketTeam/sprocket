import { Button } from "@sprocket/ui/chrome/button";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Card } from "#lib/account/Card.tsx";
import { callAccount, errorOf } from "#lib/account/client.ts";
import { useLinkSecret } from "#lib/account/useLinkSecret.ts";
import { pageHead } from "#lib/head.ts";
import { ButtonLink } from "#lib/ui/ButtonLink.tsx";

export const Route = createFileRoute("/verify")({
  head: () => ({
    meta: [...pageHead("Verify Email").meta, { name: "referrer", content: "no-referrer" }],
  }),
  component: Verify,
});

// A button, because mail scanners open links and some run the page.
function Verify() {
  const token = useLinkSecret();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [done, setDone] = useState(false);

  async function verify() {
    setBusy(true);
    setProblem(undefined);
    try {
      await callAccount("/email/verify", { token });
      setDone(true);
    } catch (error) {
      setProblem(errorOf(error, "Couldn't verify your email."));
    } finally {
      setBusy(false);
    }
  }

  if (done || token === "")
    return (
      <Card
        title={done ? "Email verified" : "Invalid link"}
        description={done ? "You can share projects now." : "Open the link from the email again."}
      >
        <div>
          <ButtonLink to="/dashboard/account">Go to Account</ButtonLink>
        </div>
      </Card>
    );
  return (
    <Card
      title="Verify Email"
      description="Only continue if the Sprocket account in the email is yours."
      problem={problem}
    >
      <div>
        <Button
          size="lg"
          disabled={busy}
          disabledWhy={!token ? "This link is incomplete" : undefined}
          onClick={() => void verify()}
        >
          Verify Email
        </Button>
      </div>
    </Card>
  );
}
