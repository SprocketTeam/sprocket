import { useEffect, useState } from "react";
import {
  acquireAssetUrl,
  assetsOf,
  isFont,
  peekAssetUrl,
  releaseAssetUrl,
} from "../../project/assets.ts";
import { familyOf, fontFamily } from "../../project/fonts.ts";
import { useStudio } from "../../project/store.ts";

const NONE: Record<string, string> = {};

/** Loads the project's fonts for the scene drawn beside it, and sets the project's own on it. It
 * sits with the scene, not in the page's head, so a popped-out window has the fonts too. */
export function SceneFonts() {
  const workspace = useStudio((s) => s.workspace);
  const ids = useStudio((s) =>
    assetsOf(s.project)
      .filter(isFont)
      .map((a) => a.id)
      .join("\n"),
  );
  const font = useStudio((s) => fontFamily(s.project.settings.font));
  const [loaded, setLoaded] = useState(NONE);
  useEffect(() => {
    if (!ids) return;
    let live = true;
    const all = ids.split("\n");
    for (const id of all)
      void acquireAssetUrl(workspace, id).then(
        (url) => live && url && setLoaded((old) => ({ ...old, [id]: url })),
      );
    return () => {
      live = false;
      for (const id of all) releaseAssetUrl(workspace, id);
    };
  }, [workspace, ids]);
  if (!ids) return null;
  // Another scene's screen may have them already; without a look, this one would flash the default font.
  const urlOf = (id: string) => loaded[id] ?? peekAssetUrl(workspace, id);
  // One range for every weight: a font with one weight isn't thickened, one with several uses them.
  const faces = ids
    .split("\n")
    .filter(urlOf)
    .map(
      (id) =>
        `@font-face{font-family:"${familyOf(id)}";src:url("${urlOf(id)}");font-weight:1 1000;font-display:block}`,
    );
  // Only the outermost nodes, so a font set on a node still reaches the ones inside it.
  const project = font && `:where([data-node]:not([data-node] *)){font-family:${font}}`;
  return <style>{[...faces, project].filter(Boolean).join("\n")}</style>;
}
