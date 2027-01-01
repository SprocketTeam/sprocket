import { useEffect, useState } from "react";

// Pixels tall a tile is drawn at, per pixel of its own height, and at most this many pixels in all.
const DETAIL = 6;
const MOST_PIXELS = 4_000_000;

const tiles = new Map<string, Promise<string | null>>();
// The finished ones, so a view that opens later draws them on its first frame.
const drawn = new Map<string, string | null>();

// Chrome draws a repeating SVG background one rounded-up tile at a time, so at most zooms each tile
// leaves a faint line at its edge. A picture repeats without one.
async function rasterize(url: string): Promise<string | null> {
  const blob = await fetch(url).then((r) => r.blob());
  if (blob.type !== "image/svg+xml") return null;
  const image = new Image();
  image.src = url;
  await image.decode();
  const w = image.naturalWidth || 1;
  const h = image.naturalHeight || 1;
  const scale = Math.min(DETAIL, Math.sqrt(MOST_PIXELS / (w * h)));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
  const png = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"));
  return png ? URL.createObjectURL(png) : null;
}

// By the image's reference, since its object URL changes each time a view lets go of it.
export function tileOf(ref: string, url: string) {
  let tile = tiles.get(ref);
  if (!tile) {
    tile = rasterize(url)
      .catch(() => null)
      .then((done) => {
        drawn.set(ref, done);
        return done;
      });
    tiles.set(ref, tile);
  }
  return tile;
}

/** The picture to repeat as a background: an SVG becomes a bitmap once, so its tiles meet cleanly. */
export function useTileUrl(ref: string, url: string | undefined): string | null {
  const [tile, setTile] = useState<{ from: string; url: string | null } | null>(null);
  useEffect(() => {
    if (!url) return;
    let live = true;
    void tileOf(ref, url).then((done) => live && setTile({ from: url, url: done }));
    return () => {
      live = false;
    };
  }, [ref, url]);
  if (!url) return null;
  return (tile?.from === url ? tile.url : drawn.get(ref)) ?? url;
}
