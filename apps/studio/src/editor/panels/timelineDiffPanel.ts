import type { TimelineEntry } from "../../project/store.ts";
import { clockTime } from "../../time.ts";

export function sideTitle(entry: TimelineEntry | undefined) {
  return entry ? clockTime(entry.time) : "Current";
}
