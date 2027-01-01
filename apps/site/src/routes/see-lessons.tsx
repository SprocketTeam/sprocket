import { Button } from "@sprocket/ui/chrome/button";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Card } from "#lib/account/Card.tsx";
import { errorOf } from "#lib/account/client.ts";
import { SIGN_OUT } from "#lib/account/switching.ts";
import { useLinkSecret } from "#lib/account/useLinkSecret.ts";
import { openLink, refuseLink } from "#lib/children/parentLink.ts";
import { TeenNotice } from "#lib/children/TeenNotice.tsx";
import { pageHead } from "#lib/head.ts";
import { ButtonAnchor, ButtonLink } from "#lib/ui/ButtonLink.tsx";

// Where the link in a teen's request goes. The Children page has Allow, because it needs the
// parent's account.
export const Route = createFileRoute("/see-lessons")({
  head: () => ({
    meta: [...pageHead("Loading…").meta, { name: "referrer", content: "no-referrer" }],
  }),
  component: SeeLessons,
});

type Request = Awaited<ReturnType<typeof openLink>>;

const CHILDREN = "/dashboard/children";
const SWITCH = `${SIGN_OUT}?next=${encodeURIComponent(`/signin?next=${encodeURIComponent(CHILDREN)}`)}`;

const WRONG_ACCOUNT = {
  email:
    "You're signed in to an account with another email. Sign in or make an account with the address that got this request.",
  age: "Your account doesn't say that you're 18 or older, so it can't accept this.",
  managed: "An organization manages your account, so it can't accept this.",
};

function SeeLessons() {
  const token = useLinkSecret();
  const [request, setRequest] = useState<Request>();
  const [failed, setFailed] = useState<string>();
  const [refused, setRefused] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();

  useEffect(() => {
    if (token === undefined) return;
    let current = true;
    setRequest(undefined);
    setFailed(undefined);
    openLink({ data: token }).then(
      (found) => current && setRequest(found),
      (error: unknown) => current && setFailed(errorOf(error, "Couldn't open the link.")),
    );
    return () => {
      current = false;
    };
  }, [token]);

  async function refuse() {
    setBusy(true);
    setProblem(undefined);
    try {
      await refuseLink({ data: token! });
      setRefused(true);
    } catch (error) {
      setProblem(errorOf(error, "Couldn't save. Try again."));
    } finally {
      setBusy(false);
    }
  }

  if (refused)
    return (
      <Card title="Request deleted" description="We deleted the request and your email address." />
    );
  if (failed)
    return (
      <Card title="Couldn't open the request" description={failed}>
        <p className="text-sm text-muted-fg">
          If you allowed it already, their lessons are on your Children page.
        </p>
        <div>
          <ButtonLink to={CHILDREN}>Go to Children</ButtonLink>
        </div>
      </Card>
    );
  if (!request) return <Card title="Loading…" />;
  return (
    <Card title={`${request.username} wants to show you their lessons`} problem={problem}>
      <TeenNotice who="parent" />
      <p className="text-sm text-muted-fg">
        {request.problem
          ? WRONG_ACCOUNT[request.problem]
          : "To allow it, continue with a Sprocket account that has this email address. You have to be 18 or older."}
      </p>
      <div className="flex justify-between">
        <Button variant="outline" size="lg" disabled={busy} onClick={() => void refuse()}>
          Don't Allow
        </Button>
        {request.problem ? (
          <ButtonAnchor href={SWITCH}>Use Another Account</ButtonAnchor>
        ) : (
          <ButtonLink to={CHILDREN}>Continue</ButtonLink>
        )}
      </div>
    </Card>
  );
}
