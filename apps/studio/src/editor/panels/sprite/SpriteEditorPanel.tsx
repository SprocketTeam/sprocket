import { RiAddLine, RiLinkM, RiLinkUnlinkM } from "@remixicon/react";
import type { IDockviewPanelProps } from "dockview-react";
import { useEffect, useState } from "react";
import { Button } from "@sprocket/ui/chrome/button";
import { Empty, EmptyContent, EmptyDescription } from "@sprocket/ui/chrome/empty";
import { Tabs, TabsList, TabsTrigger } from "@sprocket/ui/chrome/tabs";
import { newId } from "../../../id";
import { assetRef, formatSize, MAX_IMAGE_SIZE, putAssetBytes } from "../../../project/assets.ts";
import type { Asset } from "../../../project/model.ts";
import { store } from "../../../project/store.ts";
import { useAssetUrl } from "../../../ui/assetImg.ts";
import { Hint } from "../../../ui/Hint.tsx";
import { NumberEdit } from "../../../ui/NumberEdit.tsx";
import { MAX_SHEET_SIDE } from "../slicer/sheetImage.ts";
import { BitmapMode } from "./BitmapMode.tsx";
import { pngBlob, useBitmapImage } from "./bitmapImage.ts";
import { ImagePicker, NewImageButton } from "./ImagePicker.tsx";
import { isSvg, leaveImage, usePickedImage, showImage } from "./pickedImage.ts";
import { useCheckerStyle } from "./checkerStyle.ts";
import { VectorMode } from "./VectorMode.tsx";

export type SpriteEditorMode = "bitmap" | "vector";

export interface SpriteEditorParams {
  mode?: SpriteEditorMode;
}

export function SpriteEditorPanel({ params, api }: IDockviewPanelProps<SpriteEditorParams>) {
  const asset = usePickedImage();
  // Bitmap or Vector follows the picture's kind until a tab is picked for it.
  const [chosen, setChosen] = useState<{ name: string; mode: SpriteEditorMode } | null>(null);
  const [asked, setAsked] = useState(params.mode);
  if (asked !== params.mode) {
    setAsked(params.mode);
    if (params.mode && asset) setChosen({ name: asset.name, mode: params.mode });
  }
  const base = (name: string) => name.replace(/\.\w+$/, "");
  const mode: SpriteEditorMode =
    chosen && (asset ? base(chosen.name) === base(asset.name) : !chosen.name)
      ? chosen.mode
      : asset && isSvg(asset)
        ? "vector"
        : "bitmap";
  const title = asset ? `Sprite Editor (${asset.name})` : "Sprite Editor";
  useEffect(() => {
    if (api.title !== title) api.setTitle(title);
  }, [api, title]);

  return (
    <div className="flex size-full min-h-0 flex-col">
      <div className="flex h-9 shrink-0 items-center gap-2 border-b px-2">
        <Tabs
          value={mode}
          onValueChange={(v) => setChosen({ name: asset?.name ?? "", mode: v as SpriteEditorMode })}
        >
          <TabsList variant="segmented">
            <TabsTrigger value="bitmap">Bitmap</TabsTrigger>
            <TabsTrigger value="vector">Vector</TabsTrigger>
          </TabsList>
        </Tabs>
        <ImagePicker current={asset} />
        {asset && (
          <Button
            size="icon-sm"
            variant="ghost"
            className="ml-auto"
            aria-label="New Image"
            tooltip="New Image"
            onClick={leaveImage}
          >
            <RiAddLine />
          </Button>
        )}
      </div>
      {!asset ? (
        <Empty className="flex-1">
          <EmptyDescription>Select an image or Sprite to draw on it.</EmptyDescription>
          <EmptyContent>
            <NewImageButton vector={mode === "vector"} />
          </EmptyContent>
        </Empty>
      ) : mode === "vector" ? (
        <VectorMode key={base(asset.name)} asset={asset} />
      ) : isSvg(asset) ? (
        <ToBitmap key={asset.id} asset={asset} />
      ) : (
        <BitmapPixels asset={asset} />
      )}
    </div>
  );
}

function BitmapPixels({ asset }: { asset: Asset }) {
  const fresh = useBitmapImage(asset);
  // Painting saves a new picture each stroke; the last one stays up while the next loads.
  const [last, setLast] = useState(fresh);
  if (fresh.state === "ready" && fresh !== last) setLast(fresh);
  const load = fresh.state === "loading" && last.state === "ready" ? last : fresh;
  if (load.state !== "ready")
    return (
      <Empty className="flex-1">
        <EmptyDescription>{load.state === "failed" ? load.reason : "Loading…"}</EmptyDescription>
      </Empty>
    );
  return <BitmapMode asset={asset} image={load.image} imageId={load.id} />;
}

/**
 * Painting needs pixels, so a vector picture is drawn at a size you choose first: the browser
 * draws the SVG to fill it, so it stays sharp at any size instead of being blown up.
 */
function ToBitmap({ asset }: { asset: Asset }) {
  const url = useAssetUrl(assetRef(asset.id));
  const [natural, setNatural] = useState<{ width: number; height: number } | null>(null);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [linked, setLinked] = useState(true);
  const [problem, setProblem] = useState("");
  const checker = useCheckerStyle();
  useEffect(() => {
    if (!url) return;
    const image = new Image();
    image.onload = () => {
      const width = image.naturalWidth || 64;
      const height = image.naturalHeight || 64;
      setNatural({ width, height });
      setSize((s) => s ?? { width, height });
    };
    image.src = url;
  }, [url]);
  if (!url || !natural || !size)
    return (
      <Empty className="flex-1">
        <EmptyDescription>Loading…</EmptyDescription>
      </Empty>
    );
  const ratio = natural.height / natural.width;
  const clamp = (n: number) => Math.max(1, Math.min(MAX_SHEET_SIDE, Math.round(n)));
  const setWidth = (w: number) =>
    setSize({ width: clamp(w), height: linked ? clamp(w * ratio) : size.height });
  const setHeight = (h: number) =>
    setSize({ height: clamp(h), width: linked ? clamp(h / ratio) : size.width });

  const convert = async () => {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext("2d", { willReadFrequently: true, colorSpace: "srgb" })!;
    context.drawImage(image, 0, 0, size.width, size.height);
    // Read once and written by hand: the canvas's own PNG rounds see-through colors again.
    const { data } = context.getImageData(0, 0, size.width, size.height);
    const blob = await pngBlob({ width: size.width, height: size.height, data });
    if (blob.size > MAX_IMAGE_SIZE)
      return setProblem(`Image is too large as a PNG (${formatSize(blob.size)}/5 MB).`);
    const { workspace } = store.state;
    const id = newId();
    await putAssetBytes(workspace, id, blob);
    if (store.state.workspace !== workspace) return;
    const name = asset.name.replace(/\.\w+$/, "") + ".png";
    store.replaceImage(asset.id, { id, name, type: "image/png", size: blob.size });
    showImage(id);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 p-6 text-xs">
      <img
        src={url}
        alt={asset.name}
        draggable={false}
        className="max-h-48 max-w-full rounded-md border object-contain"
        style={checker}
      />
      <p className="max-w-sm text-center text-muted-fg">
        {asset.name} is a vector picture. Painting on it turns it into pixels: pick how many.
      </p>
      <div className="flex items-center gap-1.5">
        <div className="w-28">
          <NumberEdit
            lead="width"
            value={size.width}
            defaultValue={natural.width}
            min={1}
            max={MAX_SHEET_SIDE}
            onChange={(v) => setWidth(v ?? natural.width)}
          />
        </div>
        <Hint label={linked ? "Keep Proportions" : "Free Proportions"}>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Keep Proportions"
            aria-pressed={linked}
            onClick={() => setLinked(!linked)}
          >
            {linked ? <RiLinkM /> : <RiLinkUnlinkM />}
          </Button>
        </Hint>
        <div className="w-28">
          <NumberEdit
            lead="height"
            value={size.height}
            defaultValue={natural.height}
            min={1}
            max={MAX_SHEET_SIDE}
            onChange={(v) => setHeight(v ?? natural.height)}
          />
        </div>
      </div>
      <Button size="sm" onClick={() => void convert()}>
        Convert to Bitmap
      </Button>
      {problem && <p className="text-destructive">{problem}</p>}
    </div>
  );
}
