import { createFileRoute } from "@tanstack/react-router";
import { SignIn } from "#lib/account/SignIn.tsx";
import { loadSignIn } from "#lib/account/signin/load.ts";
import { pageHead } from "#lib/head.ts";

export const Route = createFileRoute("/signup")({
  validateSearch: (search: { next?: string }) => search,
  loaderDeps: ({ search }) => ({ search }),
  loader: ({ location }) => loadSignIn({ data: location.searchStr }),
  head: () => pageHead("Create Account"),
  component: SignUpPage,
});

function SignUpPage() {
  return <SignIn data={Route.useLoaderData()} start="signUp" />;
}
