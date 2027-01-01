import { createFileRoute } from "@tanstack/react-router";
import { SignIn } from "#lib/account/SignIn.tsx";
import { loadConfirm } from "#lib/account/signin/load.ts";
import { pageHead } from "#lib/head.ts";

export const Route = createFileRoute("/confirm")({
  validateSearch: (search: { next?: string }) => search,
  loaderDeps: ({ search }) => ({ search }),
  loader: ({ location }) => loadConfirm({ data: location.searchStr }),
  head: () => pageHead("Confirm It's You"),
  component: ConfirmPage,
});

function ConfirmPage() {
  return <SignIn data={Route.useLoaderData()} start="email" />;
}
