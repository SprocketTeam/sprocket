import { createRequest } from "../extensions/requests.ts";
import { isRecord } from "../isRecord.ts";
import { setItemMakingRoom } from "../project/storageRoom.ts";

// Which team a project on this device is saved to (ADR 0106). Without one, it's in the person's own
// space or not in Sprocket Cloud.

export interface TeamLink {
  id: string;
  /** What it was called when this device last heard. */
  name: string;
}

const linkKey = (workspace: string) => `sprocket:cloud-team:${workspace}`;
const changes = createRequest(0);

export function teamLinkOf(workspace: string): TeamLink | null {
  try {
    const link: unknown = JSON.parse(localStorage.getItem(linkKey(workspace)) ?? "null");
    return isRecord(link) && typeof link.id === "string" && typeof link.name === "string"
      ? { id: link.id, name: link.name }
      : null;
  } catch {
    return null;
  }
}

export function setTeamLink(workspace: string, team: TeamLink | null) {
  if (team) setItemMakingRoom(linkKey(workspace), JSON.stringify({ id: team.id, name: team.name }));
  else localStorage.removeItem(linkKey(workspace));
  changes.set(changes.get() + 1);
}

export function useTeamLink(workspace: string): TeamLink | null {
  changes.useValue();
  return teamLinkOf(workspace);
}
