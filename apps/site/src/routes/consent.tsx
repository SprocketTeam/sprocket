import { RiCheckLine } from "@remixicon/react";
import { Button } from "@sprocket/ui/chrome/button";
import { createFileRoute, notFound } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { useState } from "react";
import { Card } from "#lib/account/Card.tsx";
import { callAccount, errorOf } from "#lib/account/client.ts";
import { leave } from "#lib/account/switching.ts";
import { LinkButton } from "#lib/account/signin/StepForm.tsx";
import { pageHead } from "#lib/head.ts";
import { appRefusal, appsOpen, auth } from "#lib/server/auth.ts";
import { getRequest, goTo } from "#lib/server/page.ts";
import { sessionOf } from "#lib/server/session.ts";
import { searchAsSent } from "#lib/server/signInLoad.ts";

// An app sent someone here to sign in (ADR 0065). The address is signed, so what it says is what the app asked for.
const load = createServerFn()
  .validator((search: unknown) => (typeof search === "string" ? search : ""))
  .handler(async ({ data }) => {
    if (!appsOpen()) throw notFound();
    // Another site could put this page under its own buttons.
    setResponseHeader("content-security-policy", "frame-ancestors 'none'");
    setResponseHeader("x-frame-options", "DENY");
    const query = searchAsSent(data).slice(1);
    const session = await sessionOf(getRequest());
    if (!session) return goTo(`/signin?${query}`);
    const { user } = session;
    return {
      query,
      username: user.username ?? "",
      app: await auth().api.describeRequest({ query: { request: query } }),
      refusal: await appRefusal(user),
    };
  });

export const Route = createFileRoute("/consent")({
  loaderDeps: ({ search }) => ({ search }),
  loader: ({ location }) => load({ data: location.searchStr }),
  head: () => pageHead("Sign In"),
  component: Consent,
});

function Consent() {
  const { query, username, app, refusal } = Route.useLoaderData();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();

  async function answer(accept: boolean) {
    setBusy(true);
    setProblem(undefined);
    try {
      const { url } = await callAccount<{ url: string }>("/oauth2/consent", {
        accept,
        oauth_query: query,
      });
      location.assign(url);
    } catch (error) {
      setProblem(errorOf(error, "Couldn't sign in to the app. Go back to it and try again."));
      setBusy(false);
    }
  }

  const useAnother = () => void leave().then(() => location.assign(`/signin?${query}`));

  if (!app)
    return (
      <Card
        title="Try again"
        description="This page is too old. Go back to the app and sign in again."
      />
    );
  if (refusal)
    return (
      <Card title={`Can't sign in to ${app.name}`} description={refusal}>
        <div>
          <Button variant="outline" size="lg" onClick={useAnother}>
            Use Another Account
          </Button>
        </div>
      </Card>
    );
  const gets = [
    "See your username",
    ...(app.scopes.includes("cloud") ? ["Read and change your cloud variables in this app"] : []),
  ];
  return (
    <Card title={`Sign in to ${app.name}?`} problem={problem}>
      <p className="text-sm text-muted-fg">
        {app.name} is an app on <span className="font-medium text-fg">{app.site}</span>
        {app.maker && (
          <>
            , made by <span className="font-medium text-fg">@{app.maker}</span>
          </>
        )}
        . Sprocket didn't make it.
      </p>
      <div className="grid gap-2 rounded-xl bg-card p-4 text-sm">
        <span className="font-medium">It can:</span>
        <ul className="grid gap-1.5">
          {gets.map((item) => (
            <li key={item} className="flex gap-1.5">
              <RiCheckLine className="mt-0.5 size-4 shrink-0 text-muted-fg" />
              {item}
            </li>
          ))}
        </ul>
        <p className="text-muted-fg">It can't see your name, email, password, or projects.</p>
      </div>
      <p className="text-sm text-muted-fg">
        You're signed in as <span className="font-medium text-fg">@{username}</span>. You can
        disconnect the app in Account.
      </p>
      <div className="flex items-center justify-between">
        <LinkButton onClick={useAnother}>Use another account</LinkButton>
        <div className="flex gap-2">
          <Button variant="outline" size="lg" disabled={busy} onClick={() => void answer(false)}>
            Cancel
          </Button>
          <Button size="lg" disabled={busy} onClick={() => void answer(true)}>
            Allow
          </Button>
        </div>
      </div>
    </Card>
  );
}
