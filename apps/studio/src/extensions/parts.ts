import type { ComponentType } from "react";

/** What a built-in extension adds to the studio's window that the extension API has no place for. */
export interface StudioParts {
  id: string;
  /** Above Settings, at the bottom of the activity bar. */
  activityBar?: ComponentType;
  /** On the right of the status bar. */
  statusBar?: ComponentType;
  /** Always mounted, for the dialogs it opens and what it does in the background. */
  dialogs?: ComponentType;
  /** Closes its dialogs after one crashes. */
  dismiss?: () => void;
  /** Runs once the studio shows. */
  start?: () => void;
}
