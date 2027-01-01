import type {
  CloudStorage,
  KeptInCloud,
  TeamStorage,
  TeamWithProjects,
  TrashedProject,
} from "@sprocket/course";
import { fromStudio } from "./studio.ts";

export interface CloudProject {
  id: string;
  name: string;
  updatedAt: number;
  bytes: number;
}

export interface Usage extends CloudStorage {
  /** In their own space. */
  projects: number;
  /** All that counts toward their plan. */
  bytes: number;
  recent: CloudProject[];
  /** With `all`. */
  kept?: KeptInCloud;
}

/** What's in Sprocket Cloud, with the last few projects or `all` of them. Null when the studio can't be reached. */
export const cloudUsage = (request: Request, all = false) =>
  fromStudio<Usage>(request, `/api/account/usage${all ? "?all" : ""}`);

/** The teams someone is in with their projects, or null when the studio can't be reached. */
export const teamProjects = async (request: Request) =>
  (await fromStudio<{ teams: TeamWithProjects[] }>(request, "/api/x/sprocket.cloud/teams"))
    ?.teams ?? null;

/** What one team keeps, for someone in it. Null when the studio can't be reached. */
export const teamStorage = (request: Request, teamId: string) =>
  fromStudio<TeamStorage>(request, `/api/x/sprocket.cloud/storage?team=${teamId}`);

/** What someone sees in the trash. `teams` is false when it's only their own. */
export const trashItems = (request: Request) =>
  fromStudio<{ items: TrashedProject[]; teams: boolean }>(request, "/api/x/sprocket.cloud/trash");
