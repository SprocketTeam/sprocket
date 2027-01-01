import { createRequest } from "../../extensions/requests.ts";
import { assetsOf, isFont, isImage, isSound } from "../../project/assets.ts";
import { projectToFiles } from "../../project/git/tree.ts";
import type { Asset, Project } from "../../project/model.ts";

export const projectInfoRequest = createRequest(false);

export interface SizePart {
  count: number;
  bytes: number;
}

export interface ProjectSize {
  /** Scenes, scripts, styles, and settings. */
  code: number;
  images: SizePart;
  sounds: SizePart;
  fonts: SizePart;
  total: number;
}

/** What the project's files add up to before a `.sprocket` file packs them. */
export function projectSize(project: Project): ProjectSize {
  const encoder = new TextEncoder();
  const code = Object.values(projectToFiles(project, {})).reduce(
    (sum, file) => sum + (typeof file === "string" ? encoder.encode(file) : file).length,
    0,
  );
  const part = (test: (asset: Asset) => boolean): SizePart => {
    const found = assetsOf(project).filter(test);
    return { count: found.length, bytes: found.reduce((sum, a) => sum + a.size, 0) };
  };
  const [images, sounds, fonts] = [part(isImage), part(isSound), part(isFont)];
  return {
    code,
    images,
    sounds,
    fonts,
    total: code + images.bytes + sounds.bytes + fonts.bytes,
  };
}
