import { readCloudType, type CloudStorage, type KeptInCloud } from "@sprocket/course";
import { count, db, desc, eq } from "void/db";
import { cloudProject, sharedProject } from "../../db/schema.ts";
import { cloudStorage } from "../cloud/room.ts";
import { lessonProjects } from "../course/projects.ts";

// Server only: what someone keeps in Sprocket Cloud.

export interface CloudUsage extends CloudStorage {
  /** In their own space. */
  projects: number;
  /** All that counts toward their plan. */
  bytes: number;
}

export async function cloudUsage(userId: string): Promise<CloudUsage> {
  const [[row], storage] = await Promise.all([
    db.select({ projects: count() }).from(cloudProject).where(eq(cloudProject.userId, userId)),
    cloudStorage(userId),
  ]);
  return { ...storage, projects: row?.projects ?? 0, bytes: storage.own + storage.teams };
}

export async function recentCloudProjects(userId: string, limit = 6) {
  const rows = await db
    .select({
      id: cloudProject.projectId,
      name: cloudProject.name,
      type: cloudProject.type,
      updatedAt: cloudProject.updatedAt,
      bytes: cloudProject.size,
    })
    .from(cloudProject)
    .where(eq(cloudProject.userId, userId))
    .orderBy(desc(cloudProject.updatedAt))
    .limit(limit);
  return rows.map((r) => ({
    ...r,
    type: readCloudType(r.type),
    updatedAt: r.updatedAt.getTime(),
  }));
}

/** Each thing that counts toward someone's storage, for the site's Sprocket Cloud page (ADR 0116). */
export async function keptInCloud(userId: string): Promise<KeptInCloud> {
  const [projects, lessons, shared, teams] = await Promise.all([
    recentCloudProjects(userId, 1000),
    lessonProjects(userId),
    db
      .select({
        id: sharedProject.id,
        projectId: sharedProject.projectId,
        name: sharedProject.name,
        bytes: sharedProject.size,
        updatedAt: sharedProject.updatedAt,
      })
      .from(sharedProject)
      .where(eq(sharedProject.userId, userId)),
    db
      .select({
        id: cloudProject.projectId,
        team: cloudProject.userId,
        name: cloudProject.name,
        type: cloudProject.type,
        bytes: cloudProject.size,
        updatedAt: cloudProject.updatedAt,
      })
      .from(cloudProject)
      .where(eq(cloudProject.ownerId, userId)),
  ]);
  return {
    projects,
    lessons,
    shared: shared.map((row) => ({ ...row, updatedAt: row.updatedAt.getTime() })),
    teams: teams.map((row) => ({
      ...row,
      type: readCloudType(row.type),
      updatedAt: row.updatedAt.getTime(),
    })),
  };
}
