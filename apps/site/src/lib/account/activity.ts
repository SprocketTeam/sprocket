import { createServerFn } from "@tanstack/react-start";
import { db } from "void/db";
import { PageError } from "#lib/pageError.ts";
import { activityOf, askViews } from "#lib/server/activity.ts";
import { sessionAndBan } from "#lib/server/bansSession.ts";
import { commentDataOf } from "#lib/server/comments.ts";
import { peopleData } from "#lib/server/follows.ts";
import { submissionsOf } from "#lib/server/extensionSubmissions.ts";
import { sentReports } from "#lib/server/profileReports.ts";
import { pinnedIds } from "#lib/server/pins.ts";
import { likedIds } from "#lib/server/likes.ts";
import { notificationData } from "#lib/server/notifications.ts";
import { getRequest, keepPrivate } from "#lib/server/page.ts";
import { viewData } from "#lib/server/projectViews.ts";
import { presenceData } from "#lib/server/presence.ts";
import { wantsNotice } from "#lib/server/courses.ts";
import { bioReviewOf } from "#lib/server/profile.ts";
import { parentLinkData } from "#lib/server/parentLinks.ts";
import { managedData } from "#lib/server/managed.ts";
import { orgTeamData } from "#lib/server/orgTeams.ts";
import { teamData } from "#lib/server/teams.ts";
import { unusedData } from "#lib/server/unused.ts";

/** What Download My Data has about other people and their projects. Also for someone banned. */
export const loadActivity = createServerFn().handler(async () => {
  keepPrivate();
  const { session } = await sessionAndBan(getRequest());
  if (!session) throw new PageError(401, "Sign in first.");
  const { id } = session.user;
  const [
    people,
    notifications,
    onlineStatus,
    likes,
    comments,
    bio,
    deleteIfUnused,
    extensions,
    teams,
    organizationTeams,
    managed,
    shared,
    courseNotice,
    views,
    parentLinks,
    pinnedProjects,
    profileReports,
  ] = await Promise.all([
    peopleData(db, id),
    notificationData(db, id),
    presenceData(db, id),
    likedIds(db, id),
    commentDataOf(db, id),
    bioReviewOf(id),
    unusedData(db, id),
    submissionsOf(db, id),
    teamData(db, id),
    orgTeamData(db, id),
    managedData(db, id),
    activityOf(db, askViews, { userId: id, likes: true }, 90),
    wantsNotice(db, id),
    viewData(db, id),
    parentLinkData(db, id),
    pinnedIds(db, id),
    sentReports(db, id),
  ]);
  if (!shared) throw new PageError(503, "Couldn't reach Sprocket Studio. Try again.");
  return {
    ...people,
    ...teams,
    organizationTeams,
    managedAccount: managed,
    courseNotice,
    ...parentLinks,
    notifications,
    onlineStatus,
    likes,
    pinnedProjects,
    profileReports,
    ...views,
    likesOfYourProjects: shared.projects.map(({ id, name, allLikes }) => ({
      id,
      name,
      likes: allLikes,
    })),
    ...comments,
    bioInReview: bio?.text,
    deleteIfUnused,
    submittedExtensions: extensions,
  };
});
