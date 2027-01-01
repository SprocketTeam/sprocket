import { RiShareForwardLine, RiTeamLine, RiUploadCloud2Line } from "@remixicon/react";
import { getAccount } from "../account/client.ts";
import type { CloudProject } from "../editor/projects/projectBrowser.ts";
import type { Command } from "../editor/shell/commands.ts";
import { createRequest } from "../extensions/requests.ts";
import { openShare } from "./openShare.ts";
import { uploadProject } from "./publish.ts";

/** Asks which team or account a project is kept in; `open` is the open one. */
export const placeRequest = createRequest<CloudProject | "open" | null>(null);

export const CLOUD_COMMANDS: Command[] = [
  {
    id: "file.uploadCloud",
    title: "Save to Cloud",
    group: "File",
    icon: RiUploadCloud2Line,
    run: () => uploadProject(),
  },
  {
    id: "file.saveToTeam",
    title: "Save to Team…",
    group: "File",
    icon: RiTeamLine,
    keywords: "move cloud share together",
    when: () => !getAccount()?.child,
    run: () => placeRequest.set("open"),
  },
  {
    id: "file.share",
    title: "Share…",
    group: "File",
    icon: RiShareForwardLine,
    run: openShare,
  },
];
