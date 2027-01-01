export const projectFile = (childId: string, projectId: string) =>
  `/dashboard/children/${encodeURIComponent(childId)}/projects/${encodeURIComponent(projectId)}`;
