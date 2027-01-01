import { Button } from "@sprocket/ui/chrome/button";
import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { Card } from "#lib/account/Card.tsx";
import { callAccount, errorOf } from "#lib/account/client.ts";
import { useLinkSecret } from "#lib/account/useLinkSecret.ts";
import { pageHead } from "#lib/head.ts";
import { getRequest, keepPrivate } from "#lib/server/page.ts";
import { sessionOf } from "#lib/server/session.ts";
import { ButtonLink } from "#lib/ui/ButtonLink.tsx";

const load = createServerFn().handler(async () => {
  keepPrivate();
  const user = (await sessionOf(getRequest()))?.user;
  return user ? { username: user.username ?? "" } : null;
});

export const Route = createFileRoute("/new-email")({
  loader: () => load(),
  head: () => ({
    meta: [...pageHead("Change Email").meta, { name: "referrer", content: "no-referrer" }],
  }),
  component: NewEmail,
});

// A button, because mail scanners open links and some run the page.
function NewEmail() {
  const account = Route.useLoaderData();
  const token = useLinkSecret();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [done, setDone] = useState(false);

  async function change() {
    setBusy(true);
    setProblem(undefined);
    try {
      await callAccount("/email/change/confirm", { token });
      setDone(true);
    } catch (error) {
      setProblem(errorOf(error, "Couldn't change your email."));
    } finally {
      setBusy(false);
    }
  }

  if (!account)
    return (
      <Card
        title="Sign in first"
        description="Sign in to the account in the email, then open the link again."
      >
        <div>
          <ButtonLink to="/signin">Sign In</ButtonLink>
        </div>
      </Card>
    );
  if (done || token === "")
    return (
      <Card
        title={done ? "Email changed" : "Invalid link"}
        description={
          done ? "Use the new email to sign in from now on." : "Open the link from the email again."
        }
      >
        <div>
          <ButtonLink to="/dashboard/account">Go to Account</ButtonLink>
        </div>
      </Card>
    );
  return (
    <Card
      title="Change Email"
      description={`You're signed in as ${account.username}. This account gets the email that the link was sent to.`}
      problem={problem}
    >
      <div>
        <Button
          size="lg"
          disabled={busy}
          disabledWhy={!token ? "This link is incomplete" : undefined}
          onClick={() => void change()}
        >
          Change Email
        </Button>
      </div>
    </Card>
  );
}
