import { useEffect, useState } from "react";
import { acquireAssetUrl, assetIdOf, peekAssetUrl, releaseAssetUrl } from "../project/assets.ts";
import { useStudio } from "../project/store.ts";

/** A picture's address: `asset:<id>` becomes an object URL for the stored bytes, anything else stays. */
export function useAssetUrl(src: string): string | undefined {
  const workspace = useStudio((s) => s.workspace);
  const id = assetIdOf(src);
  const key = id && `${workspace}/${id}`;
  const [resolved, setResolved] = useState<{ key: string; url: string | undefined }>();
  useEffect(() => {
    if (!id || !key) return;
    let live = true;
    void acquireAssetUrl(workspace, id).then((url) => live && setResolved({ key, url }));
    return () => {
      live = false;
      releaseAssetUrl(workspace, id);
    };
  }, [workspace, id, key]);
  if (!id) return src || undefined;
  return resolved && resolved.key === key ? resolved.url : peekAssetUrl(workspace, id);
}
