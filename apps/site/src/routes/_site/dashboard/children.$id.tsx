import { Alert, AlertDescription, AlertTitle } from "@sprocket/ui/chrome/alert";
import { createFileRoute, notFound, Link } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { isAPIError } from "better-auth/api";
import { LocalDate } from "#lib/account/sections/LocalDate.tsx";
import { ChildData } from "#lib/children/ChildData.tsx";
import { ChildLessons } from "#lib/children/ChildLessons.tsx";
import { ChildProjects } from "#lib/children/ChildProjects.tsx";
import { ChildSignIns } from "#lib/children/ChildSignIns.tsx";
import { lessonRow } from "#lib/children/lessonRow.ts";
import { monthName } from "#lib/children/monthName.ts";
import { edited } from "#lib/dashboard/format.ts";
import { pageHead } from "#lib/head.ts";
import { Page } from "#lib/Page.tsx";
import { auth } from "#lib/server/auth.ts";
import { childData } from "#lib/server/children.ts";
import { getRequest, keepPrivate, signInFirst } from "#lib/server/page.ts";
import { sessionOf } from "#lib/server/session.ts";

const load = createServerFn()
  .validator(({ id, path }: { id: string; path: string }) => ({
    id: String(id),
    path: String(path),
  }))
  .handler(async ({ data: { id, path } }) => {
    const request = getRequest();
    if (!(await sessionOf(request))) return signInFirst(path);
    keepPrivate();
    const child = await auth()
      .api.getChild({ headers: request.headers, query: { id } })
      .catch((error: unknown) => {
        if (isAPIError(error)) throw notFound();
        throw error;
      });
    const data = await childData(child.id);
    return {
      child,
      data: data && {
        projects: data.projects.map(({ id, name, bytes, updatedAt }) => ({
          id,
          name,
          bytes,
          edited: edited(updatedAt),
        })),
        lessons: data.lessons.map(lessonRow),
      },
    };
  });

export const Route = createFileRoute("/_site/dashboard/children/$id")({
  loader: ({ params, location }) => load({ data: { id: params.id, path: location.href } }),
  // Nothing about a child stays in memory after leaving the page.
  gcTime: 0,
  head: ({ loaderData }) => (loaderData ? pageHead(loaderData.child.username) : {}),
  component: ChildPage,
});

function ChildPage() {
  const { child, data } = Route.useLoaderData();
  return (
    <Page
      narrow
      title={child.username}
      description={
        <>
          You allowed this account on <LocalDate date={child.agreedAt} />.
        </>
      }
      back={
        <Link to="/dashboard/children" className="text-sm text-muted-fg hover:text-fg">
          Children
        </Link>
      }
    >
      {data ? (
        <>
          <ChildProjects childId={child.id} projects={data.projects} />
          <ChildLessons lessons={data.lessons} />
        </>
      ) : (
        <Alert className="p-4 text-sm">
          <AlertTitle>Couldn't load their projects and lessons</AlertTitle>
          <AlertDescription className="text-sm">Try again later.</AlertDescription>
        </Alert>
      )}
      <ChildSignIns child={child} />
      <ChildData key={child.id} child={child} />
      {child.teenFrom && (
        <p className="text-sm text-muted-fg">
          From {monthName(child.teenFrom)}, when they're 13, they can add an email of their own.
          After that, you can't see or manage this account, and we delete your email from it.
        </p>
      )}
    </Page>
  );
}
