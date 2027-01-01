import type { SaveProblem } from "@sprocket/course";
import { getAccount } from "../account/client.ts";
import {
  changedSinceCloud,
  copyApart,
  forgetCloud,
  markUploaded,
  markVersion,
  publishedAt,
  uploadProject,
} from "./publish.ts";
import { cloudSave, teamProblemOf } from "./saveState.ts";
import { setTeamLink, teamLinkOf, type TeamLink } from "./teamLink.ts";
import { storeAssetFiles } from "../project/files.ts";
import { store } from "../project/store.ts";
import { notify } from "../editor/shell/notifications.ts";
import {
  downloadCloudProject,
  loadTeams,
  moveCloudProject,
  type CloudProject,
} from "../editor/projects/projectBrowser.ts";

// Saving the open project to a team (ADR 0106). Two people can't edit one together, so when someone
// else saved first, nothing is replaced until this person picks what happens to their version.

const TEAM = "the team";
export const teamNameOf = (workspace: string) => teamLinkOf(workspace)?.name || TEAM;

/** The open project as a list would have it, when it's in Sprocket Cloud. */
export function openCloudEntry(): CloudProject | null {
  const { workspace, project } = store.state;
  const updatedAt = publishedAt(workspace);
  if (!project.id || updatedAt === undefined) return null;
  const team = teamLinkOf(workspace) ?? undefined;
  return { id: project.id, name: project.name, size: 0, updatedAt, team };
}

/** Saves the open project to a team, or to the person's own projects with null. */
export async function saveOpenTo(team: TeamLink | null) {
  const { workspace } = store.state;
  const cloud = openCloudEntry();
  if (cloud && (cloud.team?.id ?? null) !== (team?.id ?? null)) await moveCloudProject(cloud, team);
  else setTeamLink(workspace, team);
  await uploadProject();
}

/** Adds the version here as another project, in the same place. */
export async function saveAsCopy() {
  const { workspace, project } = store.state;
  if (!project.id || !copyApart(workspace, project.id)) return;
  cloudSave.set({ status: "idle" });
  await uploadProject();
}

/** For a project that isn't in the team anymore, or a team they aren't in: saves it as a new one. */
export async function saveAgain(problem: SaveProblem) {
  const { workspace } = store.state;
  if (problem === "left") setTeamLink(workspace, null);
  forgetCloud(workspace);
  cloudSave.set({ status: "idle" });
  await uploadProject();
}

/** Replaces the version here with the team's. The one here stays in the Timeline. */
export async function loadNewer() {
  const { workspace } = store.state;
  const cloud = openCloudEntry();
  if (!cloud) return;
  // Without the name it has here, so theirs comes with the file.
  const got = await downloadCloudProject({ ...cloud, name: "" });
  if (!got || store.state.workspace !== workspace) return;
  const { project, files, version } = got;
  await storeAssetFiles(workspace, project, files);
  store.loadFromFile(store.state.project, "Your version");
  store.loadFromFile(project, `Loaded the newer version from ${teamNameOf(workspace)}`);
  store.flushSave();
  markVersion(workspace, version);
  markUploaded(workspace);
  cloudSave.set({ status: "idle" });
}

const told = new Map<string, number>();

/** Says when someone else saved the open project, before more work goes into an old version. */
export async function checkTeamVersion() {
  const { workspace, project } = store.state;
  const team = teamLinkOf(workspace);
  const have = publishedAt(workspace);
  if (!team || !have || !navigator.onLine || !getAccount()?.user) return;
  if (teamProblemOf(cloudSave.get(), workspace)) return;
  const teams = await loadTeams();
  const theirs = teams
    .find((t) => t.id === team.id)
    ?.projects.find((p) => p.id === project.id)?.updatedAt;
  // An upload from here may have finished meanwhile.
  const now = publishedAt(workspace) ?? 0;
  if (!theirs || theirs <= now || store.state.workspace !== workspace) return;
  if (told.get(workspace) === theirs) return;
  told.set(workspace, theirs);
  const changed = changedSinceCloud(workspace);
  notify({
    title: `Someone else saved ${project.name}`,
    detail: changed
      ? "Your version has changes that theirs doesn't. Save it as a copy to keep both."
      : "The version here is older.",
    source: team.name || "Sprocket Cloud",
    actions: [
      ...(changed ? [{ label: "Save a Copy", run: () => run(workspace, saveAsCopy) }] : []),
      { label: "Load Newer Version", run: () => run(workspace, loadNewer) },
    ],
  });
}

function run(workspace: string, action: () => Promise<void>) {
  if (store.state.workspace !== workspace) return;
  action().catch((error: unknown) =>
    notify({
      title: "Couldn't load the newer version",
      detail: error instanceof Error ? error.message : String(error),
      kind: "error",
    }),
  );
}

const CHECK_EVERY = 5 * 60 * 1000;

/** Checks as a team's project opens, and as someone comes back to it. Returns a stop function. */
export function watchTeamProject(): () => void {
  let workspace: string | null = null;
  let last = 0;
  const check = () => {
    last = Date.now();
    void checkTeamVersion();
  };
  const changed = () => {
    if (store.state.workspace === workspace) return;
    ({ workspace } = store.state);
    check();
  };
  const back = () => {
    if (document.visibilityState === "visible" && Date.now() - last > CHECK_EVERY) check();
  };
  const stop = store.subscribe(changed);
  document.addEventListener("visibilitychange", back);
  window.addEventListener("focus", back);
  changed();
  return () => {
    stop();
    document.removeEventListener("visibilitychange", back);
    window.removeEventListener("focus", back);
  };
}
