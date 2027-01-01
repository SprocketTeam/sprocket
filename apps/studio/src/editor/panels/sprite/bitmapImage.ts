import { useEffect, useState } from "react";
import { getAssetBytes } from "../../../project/assets.ts";
import type { Asset } from "../../../project/model.ts";
import { decodePng, encodePng, type LayerStack, type PngImage } from "../../../project/png.ts";
import type { Pixels } from "../../../project/sheetCutter.ts";
import { store } from "../../../project/store.ts";
import { MAX_SHEET_SIDE } from "../slicer/sheetImage.ts";

export type BitmapLoad =
  | { state: "loading" }
  | { state: "failed"; reason: string }
  | { state: "ready"; id: string; image: PngImage };

/** Any other picture's pixels, through the browser (which may round see-through colors a little). */
async function browserPixels(blob: Blob): Promise<Pixels | string> {
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const { naturalWidth: w, naturalHeight: h } = image;
    if (w > MAX_SHEET_SIDE || h > MAX_SHEET_SIDE)
      return `It's ${w}×${h}. Pictures can be up to ${MAX_SHEET_SIDE} pixels a side.`;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const context = canvas.getContext("2d", { willReadFrequently: true, colorSpace: "srgb" })!;
    context.drawImage(image, 0, 0);
    return { width: w, height: h, data: context.getImageData(0, 0, w, h).data };
  } catch {
    return "The picture couldn't be read.";
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function readBitmap(workspace: string, id: string, type: string): Promise<PngImage | string> {
  const blob = await getAssetBytes(workspace, id);
  if (!blob) return "The picture couldn't be read.";
  // PNGs are read byte for byte, so painting on one and saving it again keeps its colors exactly.
  const exact = await decodePng(new Uint8Array(await blob.arrayBuffer()));
  if (exact) {
    const { width, height } = exact.pixels;
    if (width > MAX_SHEET_SIDE || height > MAX_SHEET_SIDE)
      return `It's ${width}×${height}. Pictures can be up to ${MAX_SHEET_SIDE} pixels a side.`;
    return exact;
  }
  const pixels = await browserPixels(new Blob([blob], { type }));
  return typeof pixels === "string" ? pixels : { pixels };
}

/** The picture's pixels and paint layers, loaded again when its id changes. */
export function useBitmapImage(asset: Asset): BitmapLoad {
  const { id, type } = asset;
  const [load, setLoad] = useState<{ id: string; load: BitmapLoad }>();
  useEffect(() => {
    let live = true;
    void readBitmap(store.state.workspace, id, type).then((result) => {
      if (!live) return;
      setLoad({
        id,
        load:
          typeof result === "string"
            ? { state: "failed", reason: result }
            : { state: "ready", id, image: result },
      });
    });
    return () => {
      live = false;
    };
  }, [id, type]);
  return load && load.id === id ? load.load : { state: "loading" };
}

export async function pngBlob(pixels: Pixels, stack?: LayerStack) {
  const bytes = await encodePng(pixels, stack);
  return new Blob([bytes as Uint8Array<ArrayBuffer>], { type: "image/png" });
}
