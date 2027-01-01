import { getRouteApi } from "@tanstack/react-router";
import {
  cloudProjectUrl,
  courseUrl,
  docsUrl,
  embedUrl,
  lessonUrl,
  newTeamProjectUrl,
  studioOpenUrl,
  studioUrl,
  templateUrl,
} from "@sprocket/course";

const root = getRouteApi("__root__");

/** Who is signed in, and the news: loaded once for the whole site. `router.invalidate()` reads it again. */
export const useSite = () => root.useLoaderData();

/** Links to the studio and docs, right on the server too. */
export function useSiteLinks() {
  const { origin } = useSite();
  return {
    studio: studioUrl(origin),
    course: courseUrl(origin),
    docs: docsUrl(origin),
    lesson: (id: string) => lessonUrl(id, origin),
    newProject: studioOpenUrl("new", origin),
    template: (id: string) => templateUrl(id, origin),
    embed: (id: string) => embedUrl(id, origin),
    deviceProjects: studioOpenUrl("projects", origin),
    cloudProjects: studioOpenUrl("cloud", origin),
    cloudProject: (id: string, teamId?: string) => cloudProjectUrl(id, origin, teamId),
    newTeamProject: (teamId: string) => newTeamProjectUrl(teamId, origin),
  };
}
