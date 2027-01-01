import { createFileRoute } from "@tanstack/react-router";
import { SignIn } from "#lib/account/SignIn.tsx";
import { loadSignIn } from "#lib/account/signin/load.ts";
import { pageHead } from "#lib/head.ts";
import { toConfirm } from "#lib/moved.ts";

export const Route = createFileRoute("/signin")({
  validateSearch: (search: { next?: string }) => search,
  beforeLoad: toConfirm,
  loaderDeps: ({ search }) => ({ search }),
  loader: ({ location }) => loadSignIn({ data: location.searchStr }),
  head: () => pageHead("Sign In"),
  component: SignInPage,
});

function SignInPage() {
  return <SignIn data={Route.useLoaderData()} start="email" />;
}
