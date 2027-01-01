import { extensionSteps, extensionsReady } from "../extensions/installed.ts";
import { createFileRoute } from "@tanstack/react-router";
import { load } from "../loading.ts";
import { openStudioProject } from "../editor/projects/actions.ts";
import { openFromLink } from "../editor/projects/openFromLink.ts";
import { useStudio } from "../project/store.ts";
import { Studio } from "../studio.tsx";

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
        },
      ],
    ]),
  component: StudioRoute,
});

function StudioRoute() {
  // Each project gets a fresh editor, so no tab or panel carries over from the last one.
  const workspace = useStudio((s) => s.workspace);
  return <Studio key={workspace} />;
}
