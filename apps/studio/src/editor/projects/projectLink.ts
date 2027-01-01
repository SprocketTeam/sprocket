import { DOMAIN } from "@sprocket/course";
import {
  catalogEntry,
  confirmInstall,
  firstParty,
  outsideAllowed,
  prepareFromUrl,
} from "../../extensions/installed.ts";
import { createRequest, installRequest } from "../../extensions/requests.ts";
import { addProject, fromFile, storeAssetFiles, type AssetFiles } from "../../project/files.ts";
import type { Project } from "../../project/model.ts";
import { drawable } from "../../project/drawable.ts";
import { thumbnailOf } from "../../project/thumbnail.ts";
import { store } from "../../project/store.ts";
import { notify } from "../shell/notifications.ts";
import { openProject } from "./actions.ts";

/** How a linked project's extension gets here: already here, installed without asking, reviewed first, or not at all. */
export type LinkedExtensionState = "installed" | "trusted" | "review" | "off" | "unknown";

export interface LinkedExtension {
  id: string;
  name: string;
  source?: string;
  state: LinkedExtensionState;
}

export interface LinkedProject {
  url: string;
  host: string;
  fileName: string;
  size: number;
  project: Project;
  files: AssetFiles;
  thumbnail?: string;
  extensions: LinkedExtension[];
}

export type ProjectLink =
  | { state: "loading"; url: string }
  | { state: "error"; url: string; message: string }
  | { state: "opening"; linked: LinkedProject };

export const projectLink = createRequest<ProjectLink | null>(null);

/** Code on Sprocket's own domain is Sprocket's, so it installs without a review. */
export function sprocketHosted(url: string) {
  if (firstParty(url)) return true;
  try {
    const { hostname, protocol } = new URL(url);
    return protocol === "https:" && (hostname === DOMAIN || hostname.endsWith(`.${DOMAIN}`));
  } catch {
    return false;
  }
}

function extensionState(id: string, source: string | undefined): LinkedExtensionState {
  if (catalogEntry(id)) return "installed";
  if (!source) return "unknown";
  if (sprocketHosted(source)) return "trusted";
  return outsideAllowed() ? "review" : "off";
}

async function thumbnailUrl(project: Project, files: AssetFiles): Promise<string | undefined> {
  const src = thumbnailOf(project);
  if (!src?.startsWith("asset:")) return src;
  const id = src.slice("asset:".length);
  const bytes = files[id];
  const type = project.assets?.find((a) => a.id === id)?.type;
  return bytes
    ? URL.createObjectURL(await drawable(new Blob([bytes as Uint8Array<ArrayBuffer>], { type })))
    : undefined;
}

function release(link: ProjectLink | null) {
  if (link && "linked" in link && link.linked.thumbnail?.startsWith("blob:"))
    URL.revokeObjectURL(link.linked.thumbnail);
}

export function closeProjectLink() {
  release(projectLink.get());
  projectLink.set(null);
}

// In the tab's storage and not in the address, so only the preview can start a copy, never a link.
const COPY_KEY = "sprocket:copy-from-preview";

/** Make a Copy in the preview: opens the studio, which makes the copy. */
export function copyFromPreview(url: string) {
  sessionStorage.setItem(COPY_KEY, url);
  location.assign("/?copy");
}

/** The file that the preview asked to copy, once. */
export function takeCopyRequest(): string | null {
  const url = sessionStorage.getItem(COPY_KEY);
  sessionStorage.removeItem(COPY_KEY);
  return url;
}

export async function copyLinkedProject(url: string) {
  const loading: ProjectLink = { state: "loading", url };
  projectLink.set(loading);
  let linked: LinkedProject;
  try {
    linked = await readLinkedProject(url);
  } catch (error) {
    if (projectLink.get() === loading)
      projectLink.set({
        state: "error",
        url,
        message: error instanceof Error ? error.message : String(error),
      });
    return;
  }
  // They canceled while it loaded.
  if (projectLink.get() !== loading) return release({ state: "opening", linked });
  await openLinkedProject(linked);
}

/** The shared project that a file's address is of. */
const sharedIdOf = (url: string) =>
  firstParty(url)
    ? /\/api\/shared\/([2-9a-z]{20})\/file$/.exec(new URL(url).pathname)?.[1]
    : undefined;

/** Downloads a project file and reads it. Nothing in it runs. */
export async function readLinkedProject(
  url: string,
  headers?: Record<string, string>,
): Promise<LinkedProject> {
  let response: Response;
  try {
    response = await fetch(url, { credentials: "omit", headers });
  } catch {
    throw new Error("Couldn't download it. The site may not let other sites read its files.");
  }
  if (!response.ok) {
    const body = firstParty(url) ? await response.json().catch(() => null) : null;
    const { error } = (body ?? {}) as { error?: string };
    throw new Error(error ?? `Couldn't download it (${response.status}).`);
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  const fileName = decodeURIComponent(new URL(url).pathname.split("/").pop() || "Project");
  const { project, files } = fromFile(bytes, fileName);
  const extensions = (project.extensions ?? []).map((id): LinkedExtension => {
    const listed = project.extensionSources?.[id];
    const source = listed ? new URL(listed, url).href : undefined;
    return {
      id,
      name: catalogEntry(id)?.extension.name ?? id,
      source,
      state: extensionState(id, source),
    };
  });
  return {
    url,
    host: new URL(url).host,
    fileName,
    size: bytes.length,
    project: { ...project, name: project.name || fileName.replace(/\.[^.]+$/, "") },
    files,
    thumbnail: await thumbnailUrl(project, files),
    extensions,
  };
}

/** Installs what it can (asking first unless Sprocket hosts it), then opens a copy of the project. */
async function openLinkedProject(linked: LinkedProject) {
  projectLink.set({ state: "opening", linked });
  for (const ext of linked.extensions) {
    if (ext.state !== "trusted" && ext.state !== "review") continue;
    try {
      const pending = await prepareFromUrl(ext.source!);
      if (ext.state === "trusted" && !pending.dependencies)
        confirmInstall(pending, pending.extension.permissions);
      else await new Promise<boolean>((settle) => installRequest.set({ ...pending, settle }));
    } catch (error) {
      notify({
        title: `Couldn't install ${ext.name}`,
        detail: error instanceof Error ? error.message : String(error),
        kind: "error",
      });
    }
  }
  closeProjectLink();
  store.flushSave();
  // Someone else's dates and template aren't this copy's.
  const { template: _, ...copied } = linked.project;
  const from = sharedIdOf(linked.url);
  const id = addProject({ ...copied, created: Date.now(), ...(from && { remixOf: from }) });
  await storeAssetFiles(id, linked.project, linked.files);
  openProject(id);
}

export const EXTENSION_STATE_TEXT: Record<LinkedExtensionState, (ext: LinkedExtension) => string> =
  {
    installed: () => "Installed",
    trusted: () => "Installs from Sprocket",
    review: (ext) => `You'll review it first (${new URL(ext.source!).host})`,
    off: () => "Outside extensions are off",
    unknown: () => "Not installed here, and the file doesn't say where it's from",
  };
