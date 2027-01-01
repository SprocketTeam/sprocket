import { projectFileUrl, type StudioOpen } from "@sprocket/course";
import { newProjectRequest, openProjectRequest } from "../shell/commands.ts";
import { notify } from "../shell/notifications.ts";
import { TEMPLATE_INFO } from "../../project/templateList.ts";
import { requestNewInTeam, requestTemplate } from "./projectDialogs.ts";
import { copyLinkedProject, takeCopyRequest } from "./projectLink.ts";
import {
  cloudList,
  loadCloudProjects,
  loadTeams,
  openCloudProject,
  browserSource,
  type CloudProject,
} from "./projectBrowser.ts";

const isFileLink = (open: string) => open.includes("://") || open.startsWith("/");

// The site links into the studio with `?open=` or `?project=` (see `studioOpenUrl` in @sprocket/course); `?open=<file URL>` goes to the preview, whose Make a Copy comes back with `?copy`.
export function openFromLink() {
  const params = new URLSearchParams(location.search);
  const open = params.get("open") as StudioOpen | (string & {}) | null;
  const project = params.get("project");
  const team = params.get("team");
  if (params.has("copy")) {
    history.replaceState(history.state, "", location.pathname + location.hash);
    const url = takeCopyRequest();
    if (url) void copyLinkedProject(url);
    return;
  }
  if (!open && !project) return;
  if (open && isFileLink(open)) {
    location.replace(projectFileUrl(new URL(open, location.href).href, location.origin));
    return;
  }
  history.replaceState(history.state, "", location.pathname + location.hash);
  if (open === "new") {
    const template = params.get("template");
    if (team) void newInTeamFromLink(team);
    else if (template && TEMPLATE_INFO.some((t) => t.id === template)) requestTemplate(template);
    else newProjectRequest.set(true);
  } else if (open === "projects" || open === "cloud") {
    browserSource.set(open === "cloud" ? "cloud" : "local");
    openProjectRequest.set(true);
  }
  if (project) void (team ? openTeamFromLink(team, project) : openCloudFromLink(project));
}

async function teamFromLink(id: string) {
  const team = (await loadTeams()).find((t) => t.id === id);
  if (!team)
    notify({
      title: "Couldn't open the team",
      detail: "Check that you're signed in and that you're still in it.",
      kind: "error",
    });
  return team;
}

async function newInTeamFromLink(id: string) {
  const team = await teamFromLink(id);
  if (team) requestNewInTeam(team);
}

async function openTeamFromLink(teamId: string, id: string) {
  const team = await teamFromLink(teamId);
  const cloud = team?.projects.find((p) => p.id === id);
  if (cloud) await open(cloud);
  else {
    browserSource.set("cloud");
    openProjectRequest.set(true);
  }
}

const open = (cloud: CloudProject) =>
  openCloudProject(cloud).catch((error: unknown) =>
    notify({
      title: `Couldn't open ${cloud.name}`,
      detail: error instanceof Error ? error.message : String(error),
      kind: "error",
    }),
  );

async function openCloudFromLink(id: string) {
  await loadCloudProjects();
  const list = cloudList.get();
  const cloud = list.state === "ready" ? list.projects.find((p) => p.id === id) : undefined;
  if (!cloud) {
    browserSource.set("cloud");
    openProjectRequest.set(true);
    return;
  }
  await open(cloud);
}
