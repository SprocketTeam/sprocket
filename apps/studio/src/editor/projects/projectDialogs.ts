import {
  RiCheckboxMultipleLine,
  RiFileLine,
  RiFlagLine,
  RiLayoutTopLine,
  RiMusic2Line,
  RiQuestionLine,
  RiRocketLine,
  RiRunLine,
  RiPingPongLine,
  RiTeamLine,
  RiTimerLine,
  type RemixiconComponentType,
} from "@remixicon/react";
import { useSyncExternalStore } from "react";
import type { TeamLink } from "../../cloud/teamLink.ts";
import { findEntry, projectList } from "../../project/files.ts";
import { store } from "../../project/store.ts";
import {
  builtInWorkspace,
  setBuiltInWorkspace,
  type BuiltInWorkspace,
} from "../shell/workspaces.ts";
import { newProjectRequest, renameProjectRequest } from "../shell/commands.ts";

export const TEMPLATE_ICONS: Record<string, RemixiconComponentType> = {
  empty: RiFileLine,
  "empty-game": RiFileLine,
  timer: RiTimerLine,
  quiz: RiQuestionLine,
  website: RiLayoutTopLine,
  tasks: RiCheckboxMultipleLine,
  "brick-breaker": RiPingPongLine,
  "simple-platformer": RiFlagLine,
  "space-shooter": RiRocketLine,
  platformer: RiRunLine,
  rhythm: RiMusic2Line,
  "star-rush": RiTeamLine,
};

export function useProjects() {
  return useSyncExternalStore(projectList.subscribe, projectList.get, () => []);
}

let renameId: string | null = null;

export function requestRename(id: string) {
  renameId = id;
  renameProjectRequest.set(true);
}

export const renameTarget = () => renameId;

export function clearRenameTarget() {
  renameId = null;
}

let linkedTemplate: string | null = null;

/** Opens New Project with this template picked, as the site's templates do. */
export function requestTemplate(id: string) {
  linkedTemplate = id;
  newProjectRequest.set(true);
}

export const linkedTemplateId = () => linkedTemplate;

let newInTeam: TeamLink | null = null;

/** Opens New Project for one that goes in a team (ADR 0106). */
export function requestNewInTeam(team: TeamLink) {
  newInTeam = team;
  newProjectRequest.set(true);
}

export const linkedTeam = () => newInTeam;

export function clearLinkedTemplate() {
  newInTeam = null;
  linkedTemplate = null;
}

/**
 * Switches once the new project is open, before its editor loads a layout, so the project before it
 * keeps its own. Nothing switches when they choose to stay in that one.
 */
export function createProjectIn(workspace: BuiltInWorkspace, create: () => void) {
  if (workspace === builtInWorkspace()) return create();
  const from = store.state.workspace;
  const asked = Date.now();
  const stop = store.subscribe(() => {
    const { workspace: opened } = store.state;
    if (opened === from) return;
    stop();
    if ((findEntry(opened)?.created ?? 0) >= asked) setBuiltInWorkspace(workspace);
  });
  create();
}
