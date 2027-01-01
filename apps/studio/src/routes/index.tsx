import { extensionSteps, extensionsReady } from "../extensions/installed.ts";
import { createFileRoute } from "@tanstack/react-router";
import { load } from "../loading.ts";
import { openStudioProject } from "../editor/projects/actions.ts";
import { openFromLink } from "../editor/projects/openFromLink.ts";
import { prepareProject } from "../project/prepare.ts";
import { StudioScreen } from "../StudioScreen.tsx";

export const Route = createFileRoute("/")({
  ssr: false,
  // The loader switches the open workspace, so it must only run on a real navigation, not when a link's search params are cleared.
  preload: false,
  shouldReload: false,
  loader: () =>
    load([
      ["Loading editor", () => import("../studio.tsx")],
      ...extensionSteps(),
      [
        "Opening project",
        async () => {
          await extensionsReady();
          openStudioProject();
          openFromLink();
          await prepareProject();
        },
      ],
    ]),
  component: StudioScreen,
});
