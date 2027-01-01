import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "#lib/head.ts";
import { Page } from "#lib/Page.tsx";
import { CommentReports } from "#lib/reports/CommentReports.tsx";
import { ProfileReports } from "#lib/reports/ProfileReports.tsx";
import { ProjectReports } from "#lib/reports/ProjectReports.tsx";
import { loadReports } from "#lib/reports/staff.ts";
import { StaffResult } from "#lib/reports/StaffResult.tsx";
import { TextReviews } from "#lib/reports/TextReviews.tsx";
import { useStaffAction } from "#lib/reports/useStaffAction.ts";

export const Route = createFileRoute("/_site/dashboard_/staff/reports")({
  loader: () => loadReports(),
  // Someone who isn't staff gets no title that says what's here.
  head: ({ loaderData }) => (loaderData ? pageHead("Reports") : {}),
  component: Reports,
});

function Reports() {
  const { projects, comments, profiles, reviews, mayBan } = Route.useLoaderData();
  const { result, time, run, onSubmit } = useStaffAction();
  return (
    <Page title="Reports" narrow>
      <StaffResult result={result} />
      {!projects && (
        <p className="text-sm text-muted-fg">Couldn't load the reports. Try again in a while.</p>
      )}
      {projects?.map((project) => (
        <ProjectReports
          key={project.id}
          project={project}
          mayBan={mayBan}
          time={time}
          run={run}
          onSubmit={onSubmit}
        />
      ))}
      {comments.map((comment) => (
        <CommentReports
          key={comment.id}
          comment={comment}
          mayBan={mayBan}
          time={time}
          run={run}
          onSubmit={onSubmit}
        />
      ))}
      {profiles.map((profile) => (
        <ProfileReports
          key={profile.userId}
          profile={profile}
          mayBan={mayBan}
          time={time}
          run={run}
          onSubmit={onSubmit}
        />
      ))}
      {projects?.length === 0 && !comments.length && !profiles.length && (
        <p className="text-sm text-muted-fg">No reports</p>
      )}
      <TextReviews reviews={reviews} time={time} />
    </Page>
  );
}
