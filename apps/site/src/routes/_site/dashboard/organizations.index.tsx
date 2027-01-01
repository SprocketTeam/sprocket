import { createFileRoute, Link } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { statusOf } from "#lib/account/orgStatus.ts";
import { pageHead } from "#lib/head.ts";
import { OrgStatusBadge } from "#lib/organizations/OrgStatusBadge.tsx";
import { Page } from "#lib/Page.tsx";
import { auth } from "#lib/server/auth.ts";
import { getRequest, keepPrivate, signInFirst } from "#lib/server/page.ts";
import { requireOrganizations } from "#lib/server/session.ts";

const load = createServerFn()
  .validator((path: string) => String(path))
  .handler(async ({ data: path }) => {
    const request = getRequest();
    const session = await requireOrganizations(request);
    if (!session) return signInFirst(path);
    keepPrivate();
    const orgs = await auth().api.listOrganizations({ headers: request.headers });
    return orgs.map((org) => ({
      id: org.id,
      name: org.name,
      slug: org.slug,
      status: statusOf((org as { status?: unknown }).status),
    }));
  });

export const Route = createFileRoute("/_site/dashboard/organizations/")({
  loader: ({ location }) => load({ data: location.href }),
  // A new one would be missing from the list kept for coming back.
  gcTime: 0,
  head: ({ loaderData }) => (loaderData ? pageHead("Your organizations") : {}),
  component: YourOrganizations,
});

function YourOrganizations() {
  const organizations = Route.useLoaderData();
  return (
    <Page narrow title="Organizations">
      {organizations.length ? (
        <ul className="divide-y overflow-hidden rounded-xl bg-card">
          {organizations.map((org) => (
            <li key={org.id}>
              <Link
                to="/dashboard/organizations/$slug"
                params={{ slug: org.slug }}
                className="motion-hover flex items-center justify-between gap-4 px-4 py-3 text-sm hover:bg-accent"
              >
                <span className="font-medium">{org.name}</span>
                <OrgStatusBadge status={org.status} />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-fg">
          You're not in an organization.{" "}
          <Link to="/organizations" className="link">
            About organizations
          </Link>
        </p>
      )}
    </Page>
  );
}
