import { safeFileName } from "../ui/saveFile.ts";
import type { ExportedApp, ExportedAssets } from "../player/data.ts";
import { appDetails } from "./appDetails.ts";
import { pageHtml, type Player } from "./export/page.ts";
import type { Project } from "./model.ts";

/** One page with the player, the project, and its assets as data URLs. */
export const exportedHtml = (
  project: Project,
  assets: ExportedAssets,
  player: Player,
  storage = "",
  app?: ExportedApp,
) =>
  pageHtml({
    project,
    details: appDetails(project),
    assets,
    storage,
    player: { inline: player },
    ...(app && { app }),
  });

export const exportFileName = (name: string) => `${safeFileName(name, "project")}.html`;
