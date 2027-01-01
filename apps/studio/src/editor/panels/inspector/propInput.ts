import type { PropSpec } from "../../../project/model.ts";

export const scrubbable = (prop: PropSpec) => prop.kind === "number" || prop.kind === "length";

/** Shown in a field whose value differs between the nodes it edits. */
export const MIXED = "Mixed";

/** How a number scrubs over several nodes: from the first one's value, moving the rest along. */
export interface Shift {
  from: number;
  /** How far this drag has gone, shown in place of Mixed. */
  moved?: string;
  to: (value: number) => void;
  save: () => () => void;
}
