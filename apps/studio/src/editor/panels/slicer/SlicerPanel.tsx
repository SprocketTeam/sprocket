import type { IDockviewPanelProps } from "dockview-react";
import { useEffect } from "react";
import { Empty, EmptyDescription } from "@sprocket/ui/chrome/empty";
import { assetRef } from "../../../project/assets.ts";
import type { Asset } from "../../../project/model.ts";
import { useAssetUrl } from "../../../ui/assetImg.ts";
import { ImagePicker } from "../sprite/ImagePicker.tsx";
import { usePickedImage } from "../sprite/pickedImage.ts";
import { useSheetPixels } from "./sheetImage.ts";
import { SliceMode } from "./SliceMode.tsx";

export function SlicerPanel({ api }: IDockviewPanelProps) {
  const asset = usePickedImage();
  const title = asset ? `Slicer: ${asset.name}` : "Slicer";
  useEffect(() => {
    if (api.title !== title) api.setTitle(title);
  }, [api, title]);

  return (
    <div className="flex size-full min-h-0 flex-col">
      <div className="flex h-9 shrink-0 items-center gap-2 border-b px-2">
        <ImagePicker current={asset} />
      </div>
      {asset ? (
        <Loaded key={asset.id} asset={asset} />
      ) : (
        <Empty className="flex-1">
          <EmptyDescription>
            Select a sprite sheet (image) or a Sprite to slice it into frames.
          </EmptyDescription>
        </Empty>
      )}
    </div>
  );
}

function Loaded({ asset }: { asset: Asset }) {
  const url = useAssetUrl(assetRef(asset.id));
  const load = useSheetPixels(url);
  if (load.state !== "ready")
    return (
      <Empty className="flex-1">
        <EmptyDescription>{load.state === "failed" ? load.reason : "Loading…"}</EmptyDescription>
      </Empty>
    );
  return <SliceMode asset={asset} url={url!} pixels={load.pixels} />;
}
