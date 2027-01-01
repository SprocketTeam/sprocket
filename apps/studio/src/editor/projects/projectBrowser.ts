import type { TeamWithProjects } from "@sprocket/course";
import { createLocalStorage, createPreference } from "@ui-sdk/core";
import { useSyncExternalStore } from "react";
import { accountServer, authHeaders } from "../../account/desktopAccount.ts";
import { openSignIn } from "../../account/client.ts";
import {
  changedSinceCloud,
  CLOUD_EXTENSION,
  cloudAddress,
  forgetCloud,
  markUploaded,
  markVersion,
  publishedAt,
  splitFromCloud,
  stopUploads,
} from "../../cloud/publish.ts";
import { setTeamLink, teamLinkOf, type TeamLink } from "../../cloud/teamLink.ts";
import { createRequest } from "../../extensions/requests.ts";
import {
  addProject,
  findEntry,
  fromFile,
  projectKey,
  projectList,
  storeAssetFiles,
  updateEntry,
} from "../../project/files.ts";
import type { Project } from "../../project/model.ts";
import { thumbnailOf } from "../../project/thumbnail.ts";
import { store } from "../../project/store.ts";
import { openProject } from "./actions.ts";

export type BrowserView = "grid" | "list";
export type BrowserSource = "local" | "cloud";

/** How Open Project shows projects, and which tab it starts on. */
export const browserView = createPreference({
  values: ["grid", "list"],
  defaultValue: "grid",
  attribute: "data-project-view",
  storage: createLocalStorage("sprocket:open-project:view"),
});
export const browserSource = createPreference({
  values: ["local", "cloud"],
  defaultValue: "local",
  attribute: "data-project-source",
  storage: createLocalStorage("sprocket:open-project:source"),
});

/** What a local project's card shows: its type, and the first picture it uses. */
export interface LocalSummary {
  type?: Project["type"];
  /** The project's own cloud id, once it has published or used Cloud variables. */
  cloudId?: string;
  thumbnail?: string;
}

const summaries = new Map<string, { modified: number; summary: LocalSummary }>();

export function localSummary(id: string): LocalSummary {
  const entry = findEntry(id);
  const modified = entry?.modified ?? 0;
  const cached = summaries.get(id);
  if (cached && cached.modified === modified) return cached.summary;
  let project: Project | undefined;
  try {
    project = JSON.parse(localStorage.getItem(projectKey(id)) ?? "null") as Project | undefined;
  } catch {}
  const summary: LocalSummary = project
    ? { type: project.type, cloudId: project.id, thumbnail: thumbnailOf(project) }
    : {};
  summaries.set(id, { modified, summary });
  return summary;
}

/** The local project that is a copy of this cloud project, if any. */
export function localCopyOf({ id, team }: Pick<CloudProject, "id" | "team">): string | undefined {
  return projectList
    .get()
    .find(
      (e) =>
        localSummary(e.id).cloudId === id && (teamLinkOf(e.id)?.id ?? null) === (team?.id ?? null),
    )?.id;
}

/** What an empty list says: nothing matches the search, or there are no projects. Teams still show without any. */
export function emptyList(needle: string, shown: number, teams: number) {
  if (shown) return null;
  if (needle) return "noMatches";
  return teams ? null : "none";
}

export interface CloudProject {
  id: string;
  name: string;
  size: number;
  updatedAt: number;
  /** For a team's project (ADR 0106). */
  team?: TeamLink;
  /** Whether this person may move or delete it. Only a team's can say no. */
  manage?: boolean;
}

export type CloudList =
  | { state: "idle" }
  | { state: "loading"; projects?: CloudProject[] }
  | { state: "signedOut" }
  | { state: "offline" }
  | { state: "error"; message: string }
  | { state: "ready"; projects: CloudProject[] };

export const cloudList = createRequest<CloudList>({ state: "idle" });

let asking = 0;

export async function loadCloudProjects() {
  const ask = ++asking;
  const previous = cloudList.get();
  cloudList.set({
    state: "loading",
    ...("projects" in previous && { projects: previous.projects }),
  });
  const result = await fetchCloudProjects();
  if (ask === asking) cloudList.set(result);
}

async function fetchCloudProjects(): Promise<CloudList> {
  if (!navigator.onLine) return { state: "offline" };
  let response: Response;
  try {
    response = await fetch(`${accountServer()}/api/x/${CLOUD_EXTENSION}/projects`, {
      credentials: "same-origin",
      headers: await authHeaders(),
    });
  } catch {
    return navigator.onLine
      ? { state: "error", message: "Couldn't reach Sprocket Cloud." }
      : { state: "offline" };
  }
  if (response.status === 401) return { state: "signedOut" };
  const body = (await response.json().catch(() => ({}))) as {
    error?: string;
    projects?: CloudProject[];
  };
  if (!response.ok || !Array.isArray(body.projects))
    return { state: "error", message: body.error ?? `The server answered ${response.status}.` };
  return { state: "ready", projects: body.projects };
}

export interface CloudTeam extends TeamLink {
  mine: boolean;
  projects: CloudProject[];
}

/** The teams someone is in, with their projects. Empty until they load, or when signed out. */
export const teamList = createRequest<{ teams: CloudTeam[]; failed?: string }>({ teams: [] });

export async function loadTeams(): Promise<CloudTeam[]> {
  const failed = (message: string) => {
    teamList.set({ teams: teamList.get().teams, failed: message });
    return teamList.get().teams;
  };
  const response = await fetch(`${accountServer()}/api/x/${CLOUD_EXTENSION}/teams`, {
    credentials: "same-origin",
    headers: await authHeaders(),
  }).catch(() => null);
  if (!response) return failed("Couldn't reach Sprocket Cloud.");
  if (response.status === 401) {
    teamList.set({ teams: [] });
    return [];
  }
  const body = (await response.json().catch(() => ({}))) as {
    error?: string;
    teams?: TeamWithProjects[];
  };
  if (!response.ok || !Array.isArray(body.teams))
    return failed(body.error ?? `The server answered ${response.status}.`);
  const teams = body.teams.map(({ id, name, mine, projects }) => ({
    id,
    name,
    mine,
    projects: projects.map((project) => ({ ...project, team: { id, name } })),
  }));
  teamList.set({ teams });
  // A copy here can be from before the team was renamed, or before its name was known.
  for (const { id } of projectList.get()) {
    const link = teamLinkOf(id);
    const team = link && teams.find((t) => t.id === link.id);
    if (team && team.name !== link.name) setTeamLink(id, team);
  }
  return teams;
}

async function change(path: string, method: "DELETE" | "POST", fallback: string) {
  const response = await fetch(`${accountServer()}/api/x/${CLOUD_EXTENSION}/${path}`, {
    method,
    credentials: "same-origin",
    headers: await authHeaders(),
  });
  if (response.status === 401) {
    openSignIn();
    return false;
  }
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? fallback);
  }
  return true;
}

const reload = () => Promise.all([loadCloudProjects(), loadTeams()]);

/** Moves the project to the trash; copies on devices stay. */
export async function deleteCloudProject(cloud: CloudProject) {
  const path = `${cloud.team ? `teams/${cloud.team.id}/` : ""}projects/${cloud.id}`;
  if (!(await change(path, "DELETE", "Couldn't delete the project."))) return;
  const local = localCopyOf(cloud);
  if (local && cloud.team) {
    setTeamLink(local, null);
    forgetCloud(local);
  } else if (local) stopUploads(local);
  await reload();
}

/** Moves a cloud project to a team, or to the person's own projects with null. */
export async function moveCloudProject(cloud: CloudProject, to: TeamLink | null) {
  const query = new URLSearchParams({
    ...(cloud.team && { from: cloud.team.id }),
    ...(to && { to: to.id }),
  });
  const local = localCopyOf(cloud);
  if (!(await change(`move/${cloud.id}?${query}`, "POST", "Couldn't move the project."))) return;
  if (local) setTeamLink(local, to);
  await reload();
}

function subscribeOnline(listener: () => void) {
  addEventListener("online", listener);
  addEventListener("offline", listener);
  return () => {
    removeEventListener("online", listener);
    removeEventListener("offline", listener);
  };
}

export const useOnline = () =>
  useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );

/** The cloud's version of a project, or undefined when they have to sign in first. */
export async function downloadCloudProject(cloud: CloudProject) {
  const response = await fetch(cloudAddress(cloud.id, cloud.team?.id), {
    credentials: "same-origin",
    headers: await authHeaders(),
  });
  if (response.status === 401) return openSignIn();
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? "Couldn't download the project.");
  }
  const version = Number(response.headers.get("x-updated-at")) || cloud.updatedAt;
  const { project, files } = fromFile(new Uint8Array(await response.arrayBuffer()), cloud.name);
  // One that came back from the trash can have another ID and name than its file says.
  return {
    version,
    files,
    project: { ...project, id: cloud.id, name: cloud.name || project.name },
  };
}

/** Opens a cloud project: the local copy when the cloud has nothing newer, else the cloud's file. */
export async function openCloudProject(cloud: CloudProject, then?: () => void) {
  const local = localCopyOf(cloud);
  if (local && cloud.updatedAt <= (publishedAt(local) ?? 0)) return openProject(local, then);
  const got = await downloadCloudProject(cloud);
  if (!got) return;
  const { version, project: named, files } = got;
  store.flushSave();
  let id = localCopyOf(cloud);
  // Both changed, so the one here steps aside instead of being replaced.
  if (id && changedSinceCloud(id)) {
    splitFromCloud(id, cloud.id);
    id = undefined;
  }
  if (id) {
    await storeAssetFiles(id, named, files);
    if (store.state.workspace === id) {
      store.loadFromFile(
        named,
        `Opened ${named.name} from ${cloud.team?.name ?? "Sprocket Cloud"}`,
      );
      store.flushSave();
    } else {
      localStorage.setItem(projectKey(id), JSON.stringify(named));
      updateEntry(id, { name: named.name });
    }
  } else {
    id = addProject(named);
    await storeAssetFiles(id, named, files);
  }
  setTeamLink(id, cloud.team ?? null);
  markVersion(id, version);
  markUploaded(id);
  openProject(id, then);
}
