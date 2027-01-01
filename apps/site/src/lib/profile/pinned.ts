import type { ListedProject } from "@sprocket/course";

export const MOST_PINS = 3;

export interface ProfileProject extends ListedProject {
  pinned: boolean;
}
