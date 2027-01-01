/** Before 0, so an item at the start isn't against the edge. */
export const PAD = 10;
export const RULER_ROW = "h-6";
export const EVENT_ROW = "h-6";
export const IMAGE_ROW = "h-10";

/** What a lane does with images dropped on it. */
export type LaneDrop = (key: string) => React.HTMLAttributes<HTMLDivElement> & {
  "data-dropping"?: boolean;
};

export const DROPPING =
  "data-dropping:bg-info/10 data-dropping:ring-1 data-dropping:ring-info data-dropping:ring-inset";
