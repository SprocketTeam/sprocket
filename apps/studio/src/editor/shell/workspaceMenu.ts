import { store } from "../../project/store.ts";
import { useExtensions } from "../../extensions/installed.ts";
import { goToLink, rememberedLinks, useRememberedLinks } from "../../extensions/owned.ts";
import { changeWorkspace } from "./dock/dock.ts";
import { leaveToStudio } from "../projects/actions.ts";
import { applySidebar } from "../sidebar/sidebar.ts";
import {
  currentWorkspace,
  getWorkspace,
  ownerName,
  returnToProjectWorkspace,
  setActiveWorkspace,
  setBuiltInWorkspace,
  setContributedWorkspace,
  useWorkspaces,
  type BuiltInWorkspace,
  type CurrentWorkspace,
} from "./workspaces.ts";

/** Extensions with a project to go back to, like Academy's last lesson. */
function useExtensionWorkspaces() {
  const running = useExtensions();
  const links = useRememberedLinks();
  return running.flatMap((e) =>
    links[e.id] !== undefined && e.permissions.includes("workspaces")
      ? [{ id: e.id, name: e.name }]
      : [],
  );
}

// A forced workspace (a lesson's) can only be left by leaving its project.
const forced = () => currentWorkspace().forced;

export function openBuiltIn(builtIn: BuiltInWorkspace) {
  if (forced()) return;
  if (store.state.owner) {
    setBuiltInWorkspace(builtIn);
    leaveToStudio();
  } else changeWorkspace(() => setBuiltInWorkspace(builtIn));
}

export function openSaved(name: string) {
  const saved = getWorkspace(name);
  if (forced() || !saved) return;
  changeWorkspace(() => setActiveWorkspace(name));
  if (saved.includes.sidebar && saved.sidebar) applySidebar(saved.sidebar);
  if (saved.includes.blockTheme && saved.blockTheme) store.setBlockTheme(saved.blockTheme);
}

function openContributed(extension: string, id: string) {
  if (!forced()) changeWorkspace(() => setContributedWorkspace(extension, id));
}

function openExtensionProject(id: string) {
  if (forced() && store.state.owner?.extension !== id) return;
  const link = rememberedLinks()[id];
  if (store.state.owner?.extension === id) changeWorkspace(returnToProjectWorkspace);
  else if (link !== undefined) goToLink(id, link);
}

export function useWorkspaceActions() {
  return { contributed: openContributed };
}

/** Why another workspace can't be picked now. */
export const leaveReason = (current: CurrentWorkspace) =>
  current.forced
    ? `${ownerName()} picks the workspace while “${store.state.owner?.title}” is open. Exit ${ownerName()} first.`
    : undefined;

export const BASIC = "builtin:basic";
export const ADVANCED = "builtin:advanced";

export interface WorkspaceEntry {
  /** `builtin:basic`, `saved:<name>`, `contributed:<extension>:<id>`, or `ext:<extension>`. */
  value: string;
  name: string;
  icon?: string;
  /** The extension it comes from. */
  from?: string;
  open: () => void;
}

export interface WorkspaceGroup {
  label: string;
  entries: WorkspaceEntry[];
}

/** An entry's value for the workspace in use. */
export function valueOf(current: CurrentWorkspace) {
  if (current.kind === "saved") return `saved:${current.name}`;
  if (current.kind === "contributed") return `contributed:${current.key.slice("ext:".length)}`;
  if (current.kind === "project") return `ext:${current.from}`;
  return `builtin:${current.kind}`;
}

const BUILT_IN: WorkspaceGroup = {
  label: "Built-in",
  entries: [
    { value: BASIC, name: "Basic", icon: "seedling", open: () => openBuiltIn("basic") },
    { value: ADVANCED, name: "Advanced", icon: "hammer", open: () => openBuiltIn("advanced") },
  ],
};

/** Every workspace, as the dialog, Quick Settings, and Settings list them. Empty groups are left out. */
export function useWorkspaceGroups(): WorkspaceGroup[] {
  const { saved, contributed } = useWorkspaces();
  const projects = useExtensionWorkspaces();
  const groups: WorkspaceGroup[] = [
    BUILT_IN,
    {
      label: "Custom",
      entries: saved.map(({ name, icon }) => ({
        value: `saved:${name}`,
        name,
        icon,
        open: () => openSaved(name),
      })),
    },
    {
      label: "Extensions",
      entries: [
        ...projects.map((e) => ({
          value: `ext:${e.id}`,
          name: e.name,
          icon: "puzzle",
          from: e.name,
          open: () => openExtensionProject(e.id),
        })),
        ...contributed.map((w) => ({
          value: `contributed:${w.extension}:${w.id}`,
          name: w.title,
          icon: w.icon,
          from: w.extensionName,
          open: () => openContributed(w.extension, w.id),
        })),
      ],
    },
  ];
  return groups.filter((g) => g.entries.length > 0);
}
