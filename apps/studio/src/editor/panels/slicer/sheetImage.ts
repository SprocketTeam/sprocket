import { useEffect, useState } from "react";
import type { Pixels } from "../../../project/sheetCutter.ts";

/** Sheets bigger than this a side are too slow to search in the page. */
export const MAX_SHEET_SIDE = 4096;

export type SheetLoad =
  | { state: "loading" }
  | { state: "failed"; reason: string }
  | { state: "ready"; pixels: Pixels };

/** The sheet's pixels, once its picture has loaded. */
export function useSheetPixels(url: string | undefined): SheetLoad {
  const [load, setLoad] = useState<{ url: string; load: SheetLoad }>();
  useEffect(() => {
    if (!url) return;
    let live = true;
    const image = new Image();
    image.onload = () => {
      if (!live) return;
      const { naturalWidth: w, naturalHeight: h } = image;
      if (w > MAX_SHEET_SIDE || h > MAX_SHEET_SIDE)
        return setLoad({
          url,
          load: {
            state: "failed",
            reason: `It's ${w}×${h}. Sheets can be up to ${MAX_SHEET_SIDE} pixels a side.`,
          },
        });
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const context = canvas.getContext("2d", { willReadFrequently: true })!;
      context.drawImage(image, 0, 0);
      const { data } = context.getImageData(0, 0, w, h);
      setLoad({ url, load: { state: "ready", pixels: { width: w, height: h, data } } });
    };
    image.onerror = () =>
      live && setLoad({ url, load: { state: "failed", reason: "The picture couldn't be read." } });
    image.src = url;
    return () => {
      live = false;
    };
  }, [url]);
  return load && load.url === url ? load.load : { state: "loading" };
}

function canvasOf(px: Pixels) {
  const canvas = document.createElement("canvas");
  canvas.width = px.width;
  canvas.height = px.height;
  canvas
    .getContext("2d")!
    .putImageData(new ImageData(new Uint8ClampedArray(px.data), px.width, px.height), 0, 0);
  return canvas;
}

export const pixelsToUrl = (px: Pixels) => canvasOf(px).toDataURL("image/png");

export function pixelsToPng(px: Pixels): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvasOf(px).toBlob((blob) => (blob ? resolve(blob) : reject(new Error("PNG"))), "image/png"),
  );
}
