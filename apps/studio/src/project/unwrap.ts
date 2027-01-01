import { isRecord } from "../isRecord.ts";
import type { Project } from "./model.ts";

export function looksLikeProject(value: unknown): value is Project {
  if (!isRecord(value)) return false;
  const { scenes } = value;
  return Array.isArray(scenes) && scenes.every((s) => isRecord(s) && typeof s.id === "string");
}
