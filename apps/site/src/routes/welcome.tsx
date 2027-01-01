import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { Card } from "#lib/account/Card.tsx";
import { safeNext } from "#lib/account/client.ts";
import { TermsLinks } from "#lib/account/signin/TermsLinks.tsx";
import { pageHead } from "#lib/head.ts";
import { Overview } from "#lib/legal/Overview.tsx";
import { readerOf } from "#lib/legal/overview.ts";
import { getRequest, goTo, keepPrivate, originOf } from "#lib/server/page.ts";
import { sessionOf } from "#lib/server/session.ts";
import { ButtonAnchor } from "#lib/ui/ButtonLink.tsx";

const load = createServerFn()
  .validator((next: unknown) => (typeof next === "string" ? next : null))
  .handler(async ({ data }) => {
    const request = getRequest();
    const next = safeNext(data, originOf(request), "/start");
    const session = await sessionOf(request);
    if (!session) return goTo(next);
    keepPrivate();
    return { next, reader: readerOf(session.user.ageGroup) };
  });

/** Once, right after someone makes an account. */
export const Route = createFileRoute("/welcome")({
  validateSearch: (search: { next?: string }) => search,
  loaderDeps: ({ search }) => ({ next: search.next }),
  loader: ({ deps }) => load({ data: deps.next }),
  head: () => pageHead("Welcome"),
  component: Welcome,
});

function Welcome() {
  const { next, reader } = Route.useLoaderData();
  return (
    <Card title="Welcome to Sprocket" description="You're almost there!">
      <Overview reader={reader} />
      <p className="text-sm text-muted-fg">
        When you created your account, you agreed to the <TermsLinks guidelines />.
      </p>
      <div>
        <ButtonAnchor href={next}>Continue</ButtonAnchor>
      </div>
    </Card>
  );
}
