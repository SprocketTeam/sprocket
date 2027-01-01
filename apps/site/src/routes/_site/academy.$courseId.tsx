import { RiArrowLeftLine, RiPlayFill } from "@remixicon/react";
import { courseOf, planWith } from "@sprocket/course";
import { createFileRoute, getRouteApi, Link, notFound, redirect } from "@tanstack/react-router";
import { CourseEmoji } from "#lib/course/CourseEmoji.tsx";
import { CoursesSoon } from "#lib/course/CoursesSoon.tsx";
import { Path } from "#lib/course/Path.tsx";
import { progressIn } from "#lib/course/progress.ts";
import { pageHead } from "#lib/head.ts";
import { Page } from "#lib/Page.tsx";
import { useSite, useSiteLinks } from "#lib/site.ts";
import { ButtonAnchor } from "#lib/ui/ButtonLink.tsx";

export const Route = createFileRoute("/_site/academy/$courseId")({
  loader: ({ params }) => {
    // The one course there was, before each path became a course.
    if (params.courseId === "sprocket") throw redirect({ to: "/academy", statusCode: 307 });
    const course = courseOf(params.courseId);
    if (course?.status !== "open") throw notFound();
    return course;
  },
  head: ({ loaderData }) => (loaderData ? pageHead(loaderData.title) : {}),
  component: Course,
});

const academy = getRouteApi("/_site/academy");

function Course() {
  const course = Route.useLoaderData();
  const { account } = useSite();
  const links = useSiteLinks();
  const learning = academy.useLoaderData();
  const done = new Set(learning.done);
  const { ready, finished, next, length } = progressIn(course, done);
  const before = (course.after ?? []).flatMap((id) => courseOf(id) ?? []);
  return (
    <Page
      back={
        <Link
          to="/academy"
          className="motion-hover flex w-fit items-center gap-1.5 text-sm text-muted-fg hover:text-fg"
        >
          <RiArrowLeftLine className="size-4" />
          All courses
        </Link>
      }
      title={course.title}
      description={course.summary}
    >
      <div className="flex flex-wrap items-center gap-4 rounded-xl bg-card p-5">
        <CourseEmoji course={course} />
        <div className="grid min-w-0 flex-1 gap-0.5 text-sm">
          <p>
            For {course.audience}
            {before.map((other, i) => (
              <span key={other.id}>
                {i ? " and " : ". Best after "}
                <Link to="/academy/$courseId" params={{ courseId: other.id }} className="link">
                  {other.title}
                </Link>
              </span>
            ))}
          </p>
          {ready.length > 0 && (
            <p className="text-muted-fg tabular-nums">
              {course.requires && `Part of ${planWith(course.requires).name}. `}
              {finished
                ? `${finished} of ${ready.length} lessons done`
                : `${ready.length} lessons, about ${length}`}
              {next && `. Next: ${next.title}`}
            </p>
          )}
        </div>
        {learning.open && next && (
          <ButtonAnchor href={links.lesson(next.id)}>
            <RiPlayFill />
            {!account ? "Sign In to Start" : finished ? "Continue" : "Start"}
          </ButtonAnchor>
        )}
      </div>
      {!learning.open && <CoursesSoon notice={learning.notice} next={`/academy/${course.id}`} />}
      <Path
        units={course.units.filter((unit) => unit.lessons.length > 0)}
        done={done}
        open={learning.open}
      />
    </Page>
  );
}
