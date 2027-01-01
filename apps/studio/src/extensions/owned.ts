import {
  findExtension,
  mergeFeatures,
  qualifyFeatures,
  trustedWorkspace,
  type ProjectWorkspace,
  type WorkspaceOptions,
} from "@sprocket/lang";
import { useSyncExternalStore } from "react";
import { leaveToStudio } from "../editor/projects/actions.ts";
import { stop } from "../editor/scene/runner.ts";
import { migrateProject } from "../project/migrate.ts";
import { allScripts, type Project } from "../project/model.ts";
import { openScript } from "../editor/shell/dock/dock.ts";
import { store, type OwnerWorkspace, type WorkspaceOwner } from "../project/store.ts";
import { contributedWorkspaces } from "../editor/shell/workspaces.ts";
import { looksLikeProject } from "../project/unwrap.ts";
import { ACADEMY_ID } from "../project/lessonWorkspace.ts";

// Workspaces an extension opens on a project it brings, like Academy's lessons, and the
// `/x/<extension id>/<path>` links that lead back to them.

const LINKS_KEY = "sprocket:extension-links";

let navigate: ((extension: string, path: string) => void) | null = null;

export function setLinkNavigator(to: ((extension: string, path: string) => void) | null) {
  navigate = to;
}

export { ACADEMY_ID };

const encodePath = (path: string) => path.split("/").map(encodeURIComponent).join("/");

// Academy is the one extension with a short link.
export const linkHref = (extension: string, path: string) =>
  extension === ACADEMY_ID
    ? `/lesson/${encodePath(path)}`
    : `/x/${encodeURIComponent(extension)}/${encodePath(path)}`;

export function goToLink(extension: string, path: string) {
  if (navigate) navigate(extension, path);
  else location.assign(linkHref(extension, path));
}

let links: Record<string, string> | null = null;
const NO_LINKS: Record<string, string> = {};
const listeners = new Set<() => void>();

function readLinks(): Record<string, string> {
  try {
    const saved = JSON.parse(localStorage.getItem(LINKS_KEY) ?? "{}") as unknown;
    if (!saved || typeof saved !== "object") return {};
    return Object.fromEntries(
      Object.entries(saved).filter(
        (entry): entry is [string, string] => typeof entry[1] === "string",
      ),
    );
  } catch {
    return {};
  }
}

/** The last link opened in each extension, to go back to from Workspaces. */
export function rememberedLinks(): Record<string, string> {
  return (links ??= readLinks());
}

function subscribeLinks(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useRememberedLinks() {
  return useSyncExternalStore(subscribeLinks, rememberedLinks, () => NO_LINKS);
}

function setLinks(next: Record<string, string>) {
  links = next;
  try {
    localStorage.setItem(LINKS_KEY, JSON.stringify(next));
  } catch {
    // A convenience; losing it is fine.
  }
  for (const listener of listeners) listener();
}

function rememberLink(extension: string, path: string) {
  if (rememberedLinks()[extension] !== path) setLinks({ ...rememberedLinks(), [extension]: path });
}

export function forgetLinks(extension: string) {
  const { [extension]: _, ...rest } = rememberedLinks();
  setLinks(rest);
}

let handling: { extension: string; path: string; opened: boolean } | null = null;

/** Runs the extension's link handler; true when it opened a workspace of its own. */
export async function whileHandlingLink(
  extension: string,
  path: string,
  run: () => Promise<void>,
): Promise<boolean> {
  handling = { extension, path, opened: false };
  const current = handling;
  try {
    await run();
  } finally {
    if (handling === current) handling = null;
  }
  return current.opened;
}

export const ownedWorkspaceKey = (extension: string, id: string) => `ext:${extension}:${id}`;

interface OwnedPlace {
  workspace: string;
  /** Opens instead of the project it brings. */
  project?: Project;
  opened(): void;
}
const places = new Map<string, OwnedPlace>();

/** Where the next project it opens with this id is kept, when that isn't this browser: a lesson's is in the account. */
export function setOwnedPlace(extension: string, id: string, place: OwnedPlace) {
  places.set(ownedWorkspaceKey(extension, id), place);
}

/** The workspace its project opens in: the options' own features, then the workspace it names or writes. */
function ownerWorkspace(extension: string, options: WorkspaceOptions) {
  const named =
    typeof options.workspace === "string"
      ? contributedWorkspaces().find((w) => w.extension === extension && w.id === options.workspace)
      : options.workspace;
  const written: ProjectWorkspace = named ? qualifyFeatures({ ...named }, extension) : {};
  const { workspace, problems } = trustedWorkspace(findExtension(extension) ?? {}, written);
  const own = (options.panels ?? []).map((p) => `${extension}/${p}`);
  const features = mergeFeatures(
    {
      views: options.views ?? {},
      // None but its own unless it lists some.
      extensions: options.extensions ?? workspace.extensions ?? [],
      ...(options.blocks && { blocks: options.blocks }),
    },
    {
      ...(workspace.views && { views: workspace.views }),
      // Its own side panels always open in it.
      ...(workspace.panels && { panels: [...workspace.panels, ...own] }),
      ...(workspace.hidePanels && { hidePanels: workspace.hidePanels }),
      ...(workspace.menus && { menus: workspace.menus }),
      ...(workspace.hideCommands && { hideCommands: workspace.hideCommands }),
      ...(workspace.blocks && { blocks: workspace.blocks }),
      ...(workspace.settings && { settings: workspace.settings }),
    },
  );
  const value: OwnerWorkspace = {
    title: workspace.title ?? options.title,
    ...(workspace.icon && { icon: workspace.icon }),
    features,
    ...(workspace.layout && { layout: workspace.layout }),
    locked: !!workspace.locked,
    forced: !!(workspace as ProjectWorkspace).force,
  };
  return { workspace: value, problems };
}

/** Opens its project; the problems are what its workspace asked for and wasn't allowed. */
export function openOwnedWorkspace(extension: string, options: WorkspaceOptions): string[] {
  const { project } = options;
  if (!looksLikeProject(project)) throw new Error("That isn't a project Sprocket can open.");
  const inLink = handling?.extension === extension ? handling : null;
  if (!inLink && options.link !== undefined) {
    goToLink(extension, options.link);
    return [];
  }
  const { workspace, problems } = ownerWorkspace(extension, options);
  const owner: WorkspaceOwner = {
    extension,
    id: options.id,
    title: options.title,
    views: options.views ?? {},
    panels: options.panels ?? [],
    extensions: options.extensions ?? [],
    ...(options.blocks && { blocks: options.blocks }),
    workspace,
  };
  stop();
  const key = ownedWorkspaceKey(extension, options.id);
  const place = places.get(key);
  places.delete(key);
  store.openWorkspace(
    place?.workspace ?? key,
    () => migrateProject(structuredClone(project)),
    owner,
    place?.project,
  );
  place?.opened();
  if (inLink) {
    inLink.opened = true;
    rememberLink(extension, options.link ?? inLink.path);
  }
  return problems;
}

/** Only in a workspace this extension opened; false when another project is open. */
export function replaceOwnedProject(extension: string, project: unknown, label: string) {
  if (store.state.owner?.extension !== extension) return false;
  if (!looksLikeProject(project)) return false;
  stop();
  const next = migrateProject(structuredClone(project));
  store.startOver(next, label);
  // Its scripts have new ids, so the old tabs closed; show the first one.
  const first = allScripts(next)[0];
  if (first) openScript(first.script.id);
  return true;
}

export function closeOwnedWorkspace(extension: string) {
  if (store.state.owner?.extension === extension) leaveToStudio();
}
