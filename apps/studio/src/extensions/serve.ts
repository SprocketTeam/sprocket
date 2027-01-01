import { startLessonOver } from "../course/projects.ts";
import { serveCloud } from "../cloud/serve.ts";
import { listProjects, serveProject } from "../cloud/projects.ts";
import { serveOwnShare } from "../cloud/shares.ts";
import { listTeams, moveProject, serveStorage, serveTrash } from "../cloud/teams.ts";

// Server only: `/api/x/<extension>/<path>`, the server parts of built-in extensions. An extension
// reaches only its own, through `Sprocket.account.fetch` (ADR 0043).
const SERVERS: Record<string, (request: Request, path: string) => Response | Promise<Response>> = {
  "sprocket.cloud": (request, path) => {
    const [name, id = "", part, projectId = "", ...rest] = path.split("/");
    if (rest.length) return nothing();
    if (part !== undefined)
      return name === "teams" && part === "projects"
        ? serveProject(request, projectId, id)
        : nothing();
    switch (name) {
      // The published projects, or one's file.
      case "projects":
        return id ? serveProject(request, id) : listProjects(request);
      // The teams someone is in, with their projects. `teams/<team>/projects/<id>` is one's file.
      case "teams":
        return id ? nothing() : listTeams(request);
      case "trash":
        return serveTrash(request, id);
      case "move":
        return moveProject(request, id);
      case "storage":
        return serveStorage(request);
      // A lesson's project, to start it over from the site. The studio uses `/api/academy/projects`.
      case "lessons":
        return startLessonOver(request, id);
      // How a project is shared.
      case "shares":
        return serveOwnShare(request, id);
      default:
        return nothing();
    }
  },
  // A project's cloud variables: `<project>`.
  "sprocket.cloud-blocks": serveCloud,
};

const nothing = () => Response.json({ error: "Nothing here." }, { status: 404 });

export function serveExtension(request: Request, extension: string, path: string) {
  const serve = Object.hasOwn(SERVERS, extension) ? SERVERS[extension] : undefined;
  if (!serve) return nothing();
  return serve(request, path);
}
