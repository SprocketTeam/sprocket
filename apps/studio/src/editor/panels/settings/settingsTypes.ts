import type { ButtonConfirm } from "@sprocket/ui/chrome/button";

export type Category =
  | "Editor"
  | "Scene"
  | "Explorer"
  | "Files"
  | "Source Control"
  | "Run"
  | "Notifications"
  | "Appearance"
  | "Extensions"
  | "Accessibility"
  | "Account"
  | "Danger Zone";
export const CATEGORIES: Category[] = [
  "Editor",
  "Scene",
  "Explorer",
  "Files",
  "Source Control",
  "Run",
  "Notifications",
  "Appearance",
  "Extensions",
  "Accessibility",
  "Account",
  "Danger Zone",
];
export const DANGER_ZONE: Category = "Danger Zone";
export const SHORTCUTS = "Keyboard Shortcuts";

export interface Choice {
  value: string;
  label: string;
}

export interface Setting<T extends boolean | string = boolean | string> {
  id: string;
  category: Category;
  title: string;
  description: string;
  default: T;
  choices?: Choice[];
  /** Asked before a switch turns on. */
  confirm?: ButtonConfirm;
  useValue: () => T;
  set: (value: T) => void;
  /** Shown in place of the dropdown, or under the checkbox. */
  control?: (props: ControlProps) => React.ReactNode;
}

export interface ControlProps {
  id: string;
  /** What the row shows, which is the project's when it's for the project. */
  value: boolean | string;
  set: (value: boolean | string) => void;
}
