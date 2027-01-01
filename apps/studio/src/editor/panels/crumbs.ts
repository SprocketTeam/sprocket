import type { Project } from "../../project/model.ts";
import { revealInAssets } from "../scene/sceneMenu.ts";
import { folderChain } from "./hierarchy/reveal.ts";

export interface Crumb {
  name: string;
  label?: string;
  /** Without one it's only text. */
  go?: () => void;
}

const inAssets = ({ id, name }: { id: string; name: string }): Crumb => ({
  name,
  label: "Reveal in Assets",
  go: () => revealInAssets(id),
});

/** A file's folders from the top level down, then the file. */
export const fileCrumbs = (
  project: Project,
  file: { id: string; name: string; folder?: string },
): Crumb[] => [...folderChain(project, file.folder), file].map(inAssets);
