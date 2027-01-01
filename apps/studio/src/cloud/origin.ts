import { SHARE_ID } from "@sprocket/course";
import { findEntry } from "../project/files.ts";
import type { Project } from "../project/model.ts";

// Where a project comes from, for its statistics (ADR 0103). It's what the project's file says, so
// nothing may depend on it being true.

/** Goes with an upload or a share. */
export function originOf(workspace: string, project: Project): Record<string, string> {
  const created = project.created ?? findEntry(workspace)?.created;
  return {
    ...(created && { created: String(created) }),
    ...(project.template && { template: project.template }),
    ...(project.remixOf && { remixOf: project.remixOf }),
  };
}

const FIRST = Date.UTC(2026, 9, 1);

/** The same on the server, without what can't be. */
export function readOrigin(params: URLSearchParams, now: number) {
  const created = Number(params.get("created"));
  const template = params.get("template") ?? "";
  const remixOf = params.get("remixOf") ?? "";
  return {
    madeAt: created >= FIRST && created <= now ? new Date(created) : null,
    template: /^[a-z0-9-]{1,40}$/.test(template) ? template : null,
    remixOf: SHARE_ID.test(remixOf) ? remixOf : null,
  };
}
