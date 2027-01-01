import { createFileRoute, notFound } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { Apps } from "#lib/account/apps/Apps.tsx";
import { pageHead } from "#lib/head.ts";
import { Page } from "#lib/Page.tsx";
import { appRefusal, appsOpen, auth } from "#lib/server/auth.ts";
import { getRequest, keepPrivate, signInFirst } from "#lib/server/page.ts";
import { sessionOf } from "#lib/server/session.ts";

const load = createServerFn()
  .validator((path: string) => String(path))
  .handler(async ({ data: path }) => {
    if (!appsOpen()) throw notFound();
    const request = getRequest();
    const session = await sessionOf(request);
    if (!session) return signInFirst(path);
    keepPrivate();
    const refusal = await appRefusal(session.user);
    if (refusal) return { refusal, mine: [] };
    const { mine } = await auth().api.listApps({ headers: request.headers });
    return { refusal, mine };
  });

export const Route = createFileRoute("/_site/dashboard/apps")({
  loader: ({ location }) => load({ data: location.href }),
  head: ({ loaderData }) => (loaderData ? pageHead("Apps") : {}),
  component: AppsPage,
});

function AppsPage() {
  const { refusal, mine } = Route.useLoaderData();
  if (!refusal) return <Apps apps={mine} />;
  return (
    <Page narrow title="Apps" description={refusal}>
      {null}
    </Page>
  );
}
