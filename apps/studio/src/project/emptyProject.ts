import { SCHEMA, type Project, type ProjectType } from "./model.ts";

export function emptyProject(type: ProjectType = "app"): Project {
  return { schema: SCHEMA, name: "Untitled", type, scenes: [], settings: {} };
}
