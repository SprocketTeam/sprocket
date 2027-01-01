import type { StudioParts } from "../extensions/parts.ts";
import { AccountMenu } from "./AccountMenu.tsx";
import { AccountSync } from "./AccountSync.tsx";
import { placeRequest } from "./commands.ts";
import { CLOUD } from "./extension.ts";
import { askForFeedback } from "./feedback.ts";
import { SaveItem } from "./SaveItem.tsx";
import { ShareDialog } from "./ShareDialog.tsx";
import { shareRequest } from "./share.ts";
import { teamSaveRequest } from "./saveState.ts";
import { TeamDialogs } from "./TeamDialogs.tsx";

export const cloudParts: StudioParts = {
  id: CLOUD,
  activityBar: AccountMenu,
  statusBar: SaveItem,
  dialogs: () => (
    <>
      <AccountSync />
      <ShareDialog />
      <TeamDialogs />
    </>
  ),
  dismiss() {
    shareRequest.set(false);
    placeRequest.set(null);
    teamSaveRequest.set(null);
  },
  start: askForFeedback,
};
