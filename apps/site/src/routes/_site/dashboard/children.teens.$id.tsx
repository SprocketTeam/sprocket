import { Alert, AlertDescription, AlertTitle } from "@sprocket/ui/chrome/alert";
import { Button } from "@sprocket/ui/chrome/button";
import { FieldError } from "@sprocket/ui/chrome/field";
import { createFileRoute, Link, notFound, useNavigate } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { db } from "void/db";
import { LocalDate } from "#lib/account/sections/LocalDate.tsx";
import { Section } from "#lib/account/Section.tsx";
import { ChildLessons } from "#lib/children/ChildLessons.tsx";
import { lessonRow } from "#lib/children/lessonRow.ts";
import { endMyTeen } from "#lib/children/parentLink.ts";
import { pageHead } from "#lib/head.ts";
import { Page } from "#lib/Page.tsx";
import { PageError } from "#lib/pageError.ts";
import { teenLessons } from "#lib/server/children.ts";
import { getRequest, keepPrivate, signInFirst } from "#lib/server/page.ts";
import { teenOf } from "#lib/server/parentLinks.ts";
import { sessionOf } from "#lib/server/session.ts";
import { useChange } from "#lib/teams/useChange.ts";

const load = createServerFn()
  .validator(({ id, path }: { id: string; path: string }) => ({
    id: String(id),
    path: String(path),
  }))
  .handler(async ({ data: { id, path } }) => {
    const session = await sessionOf(getRequest());
    if (!session) return signInFirst(path);
    keepPrivate();
    const { userId, username, since } = await teenOf(db, session.user.id, id).catch(
      (error: unknown) => {
        if (error instanceof PageError && error.status === 404) throw notFound();
        throw error;
      },
    );
    const lessons = await teenLessons(userId);
    return {
      id,
      username,
      since,
      lessons: lessons?.map((lesson) => ({ ...lessonRow(lesson), wrong: lesson.wrong })) ?? null,
    };
  });

export const Route = createFileRoute("/_site/dashboard/children/teens/$id")({
  loader: ({ params, location }) => load({ data: { id: params.id, path: location.href } }),
  // Nothing about a teen stays in memory after leaving the page.
  gcTime: 0,
  head: ({ loaderData }) => (loaderData ? pageHead(loaderData.username) : {}),
  component: TeenPage,
});

function TeenPage() {
  const { id, username, since, lessons } = Route.useLoaderData();
  const navigate = useNavigate();
  const { change, busy, problem } = useChange();
  const stop = () =>
    change(
      () => endMyTeen({ data: id }),
      () => navigate({ to: "/dashboard/children" }),
    );
  return (
    <Page
      narrow
      title={username}
      description={
        <>
          You've seen their lessons since <LocalDate date={since} />.
        </>
      }
      back={
        <Link to="/dashboard/children" className="text-sm text-muted-fg hover:text-fg">
          Children
        </Link>
      }
    >
      {lessons ? (
        <ChildLessons lessons={lessons} />
      ) : (
        <Alert className="p-4 text-sm">
          <AlertTitle>Couldn't load their lessons</AlertTitle>
          <AlertDescription className="text-sm">Try again later.</AlertDescription>
        </Alert>
      )}
      <Section title="Stop seeing their lessons">
        <div>
          <Button
            size="lg"
            variant="outline"
            disabled={busy}
            confirm={{
              title: `Stop seeing ${username}'s lessons?`,
              description: "To see them again, they have to send you a new request.",
              action: "Stop",
            }}
            onClick={() => void stop()}
          >
            Stop…
          </Button>
        </div>
        <FieldError className="text-sm">{problem}</FieldError>
      </Section>
    </Page>
  );
}
