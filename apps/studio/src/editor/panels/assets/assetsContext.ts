import type { Project } from "../../../project/model.ts";
import type { AssetDnd } from "./assetDnd.ts";

/** What every row and tile of the panel reads from it. */
export type AssetsContext = {
  project: Project;
  grid: boolean;
  searching: boolean;
  renaming: string | null;
  setRenaming: (id: string | null) => void;
  /** The folder or scene it shows, or nothing at the top level. */
  place: string | undefined;
  go: (next: string | undefined) => void;
  /** Pastes what was cut or copied into a folder, or the one it shows. */
  paste: (folder?: string) => void;
  /** How many things each folder and scene holds. */
  counts: ReadonlyMap<string, number>;
  dnd: AssetDnd;
  sceneId: string;
  mainFileId: string | undefined;
};
