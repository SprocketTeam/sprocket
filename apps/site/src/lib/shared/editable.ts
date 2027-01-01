import type { KeptInCloud } from "@sprocket/course";

/** The project that a shared copy is of, when it's still in the account's cloud or in one of its teams. */
export function editableProject(
  kept: Pick<KeptInCloud, "projects" | "shared" | "teams">,
  shareId: string,
): { id: string; team?: string } | null {
  const id = kept.shared.find((copy) => copy.id === shareId)?.projectId;
  if (!id) return null;
  if (kept.projects.some((project) => project.id === id)) return { id };
  const inTeam = kept.teams.find((project) => project.id === id);
  return inTeam ? { id, team: inTeam.team } : null;
}
