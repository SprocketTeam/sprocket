import { assetRef } from "../../../project/assets.ts";
import type { Asset } from "../../../project/model.ts";
import { AssetImg } from "../../../ui/AssetImg.tsx";
import { useFramesOf } from "./frames.ts";
import { onionSkin } from "./spriteSession.ts";

/** The frame before this one, faint, to draw over. */
export function OnionSkin({ asset }: { asset: Asset }) {
  const on = onionSkin.useValue();
  const frames = useFramesOf(asset);
  const before =
    on && frames ? frames.refs[frames.refs.indexOf(assetRef(asset.id)) - 1] : undefined;
  if (!before) return null;
  return (
    <AssetImg
      src={before}
      alt=""
      draggable={false}
      className="pointer-events-none absolute inset-0 size-full object-contain opacity-35"
      style={{ imageRendering: "pixelated" }}
    />
  );
}
