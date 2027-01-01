import {
  assetIdOf,
  assetsOf,
  getAssetBytes,
  isFont,
  isImage,
  peekAssetUrl,
  preloadAssets,
} from "../../project/assets.ts";
import { familyOf } from "../../project/fonts.ts";
import { allNodes, type Project } from "../../project/model.ts";
import { currentSurfaces } from "../shell/surfaces.ts";
import { tileOf } from "./tileImage.ts";

async function holdFont(workspace: string, id: string, doc: Document) {
  const blob = await getAssetBytes(workspace, id);
  const Face = doc.defaultView?.FontFace;
  if (!blob || !Face) return;
  // The same range SceneFonts gives each font.
  const face = new Face(familyOf(id), await blob.arrayBuffer(), { weight: "1 1000" });
  doc.fonts.add(await face.load());
  return () => void doc.fonts.delete(face);
}

/**
 * Loads a project's pictures and fonts for as long as it runs. A screen that isn't open yet has
 * nothing loaded, so without this it draws once with plain boxes and the default font.
 */
export function holdRunAssets(workspace: string, project: Project) {
  let live = true;
  const releases: (() => void)[] = [];
  const release = (done: (() => void) | undefined) => {
    if (!done) return;
    if (live) releases.push(done);
    else done();
  };
  const all = assetsOf(project);
  const images = preloadAssets(
    workspace,
    all.filter(isImage).map((a) => a.id),
  );
  release(images.release);
  const tiled = new Set(
    project.scenes.flatMap((s) =>
      allNodes(s.root).flatMap((n) => (n.type === "Shape2D" ? String(n.props.image ?? "") : [])),
    ),
  );
  const tiles = images.done.then(() => {
    const making: Promise<unknown>[] = [];
    for (const ref of tiled) {
      const id = assetIdOf(ref);
      const url = id && peekAssetUrl(workspace, id);
      if (url) making.push(tileOf(ref, url));
    }
    return Promise.all(making);
  });
  const docs = [...new Set([document, ...currentSurfaces().map((s) => s.ownerDocument)])];
  const fonts = all
    .filter(isFont)
    .flatMap(({ id }) =>
      docs.map((doc) => holdFont(workspace, id, doc).then(release, () => undefined)),
    );
  return {
    ready: Promise.all([tiles, ...fonts]).then(
      () => undefined,
      () => undefined,
    ),
    release: () => {
      live = false;
      for (const done of releases.splice(0)) done();
    },
  };
}
