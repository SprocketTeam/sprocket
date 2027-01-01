import { createRequest } from "../../../extensions/requests.ts";
import { kept } from "../../../hot.ts";
import type { PropValue } from "../../../project/model.ts";
import type { CopiedItems, Sheet } from "./timeline.ts";

/** What a drag shows until it ends, so nothing is written to the project before that. */
export interface TimelineDraft {
  /** The sheet as it would be, with every item still under the id it had when the drag began. */
  sheet?: Sheet;
  length?: number;
  /** The selection a box would make. */
  picked?: ReadonlySet<string>;
  box?: { x: number; y: number; w: number; h: number };
  /** The time under the drag, and whether it landed on another item. */
  at?: { time: number; hit: boolean };
}

/** The playhead and the drag, kept out of React state so moving them renders only what shows them. */
export const createTimelineSession = () => ({
  clock: createRequest(0),
  draft: createRequest<TimelineDraft | null>(null),
  /** The last event that playback passed. */
  flash: createRequest<{ name: string; n: number } | null>(null),
  /** What scripts have changed on the sprite by the playhead. */
  changes: createRequest<Record<string, PropValue> | undefined>(undefined),
});

export type TimelineSession = ReturnType<typeof createTimelineSession>;

/** What the open Animation panel can do, for commands and its menus. */
export interface TimelineActions {
  play: () => void;
  toStart: () => void;
  toEnd: () => void;
  addEvent: () => void;
  hasPicked: () => boolean;
  hasItems: () => boolean;
  frameCount: () => number;
  selectAll: () => void;
  cut: () => void;
  copy: () => void;
  paste: () => void;
  duplicate: () => void;
  remove: () => void;
  spaceEvenly: () => void;
  zoomToFit: () => void;
}

export const activeTimeline = kept(import.meta.hot, "activeTimeline", () =>
  createRequest<TimelineActions | null>(null),
);

/** Copied items, with the project whose images they show. */
export const timelineClipboard = kept(import.meta.hot, "timelineClipboard", () =>
  createRequest<{ workspace: string; items: CopiedItems } | null>(null),
);
