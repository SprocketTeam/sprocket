import { createFileRoute, getRouteApi } from "@tanstack/react-router";
import { Catalog } from "#lib/course/Catalog.tsx";
import { pageHead } from "#lib/head.ts";
import { Page } from "#lib/Page.tsx";

export const Route = createFileRoute("/_site/academy/")({
  head: () => pageHead("Academy"),
  component: Academy,
});

const academy = getRouteApi("/_site/academy");

function Academy() {
  return (
    <Page
      title="Academy"
      description="Short courses where you build something real. Take them in any order."
    >
      <Catalog learning={academy.useLoaderData()} path="/academy" />
    </Page>
  );
}
