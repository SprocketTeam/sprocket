import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { Catalog } from "#lib/course/Catalog.tsx";
import { finishedLessons } from "#lib/course/finished.ts";
import { pageHead } from "#lib/head.ts";
import { Page } from "#lib/Page.tsx";
import { getRequest, keepPrivate, signInFirst } from "#lib/server/page.ts";
import { sessionOf } from "#lib/server/session.ts";

const load = createServerFn().handler(async () => {
  if (!(await sessionOf(getRequest()))) return signInFirst("/dashboard/academy");
  keepPrivate();
  return finishedLessons();
});

export const Route = createFileRoute("/_site/dashboard/academy")({
  loader: () => load(),
  head: () => pageHead("Academy"),
  component: Academy,
});

function Academy() {
  return (
    <Page title="Academy">
      <Catalog learning={Route.useLoaderData()} path="/dashboard/academy" />
    </Page>
  );
}
