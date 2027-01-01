import { cn } from "@sprocket/ui/lib/utils";
import { memo, useContext } from "react";
import { type PropValue } from "../../../project/model.ts";
import { useAssetUrl } from "../../../ui/assetImg.ts";
import { ViewZoom } from "../viewZoom.ts";
import { useTileUrl } from "../tileImage.ts";
import {
  frameKey,
  layerImages,
  layerKey,
  SHOWN,
  shownAt,
  type SpriteAnimation,
} from "../../../project/keyframes.ts";

// With no picture (none yet, still loading, or gone) it keeps its box, so it can still be picked.
export function SpriteBody({ name, p }: { name: string; p: Record<string, PropValue> }) {
  const image = useAssetUrl(String(p.image ?? ""));
  const size = Number(p.size);
  const flip = p.flipX ? "scaleX(-1)" : undefined;
  if (image)
    return (
      <img
        src={image}
        alt={name}
        draggable={false}
        // The browser may otherwise draw a new or copied picture a frame late.
        decoding="sync"
        className="block max-w-none"
        style={{
          width: size,
          height: size,
          objectFit: "contain",
          transform: flip,
          imageRendering: p.smoothing === false ? "pixelated" : undefined,
        }}
      />
    );
  return (
    <span role="img" aria-label={name} className="block" style={{ width: size, height: size }} />
  );
}

// Hidden frames stay laid out (visibility, not display), so they're decoded before they show.
// Memoized: a moving sprite redraws its body every frame, but only two of its frames change.
const FrameImg = memo(function FrameImg({
  src,
  shown,
  size,
}: {
  src: string;
  shown: boolean;
  size: number;
}) {
  const image = useAssetUrl(src);
  if (!image) return null;
  return (
    <img
      src={image}
      alt=""
      draggable={false}
      decoding="sync"
      className="absolute inset-0 block max-w-none"
      style={{
        width: size,
        height: size,
        objectFit: "contain",
        visibility: shown ? "visible" : "hidden",
      }}
    />
  );
});

// Every frame and layer picture of every animation stays mounted under its own key, so neither a
// new frame nor a new animation waits on a picture to load.
export function AnimatedBody({
  name,
  p,
  animations,
}: {
  name: string;
  p: Record<string, PropValue>;
  animations: SpriteAnimation[];
}) {
  const size = Number(p.size);
  const current = animations.find((a) => a.name === p.animation)!;
  const count = current.frames.length;
  const at = count ? Math.max(0, Math.floor(Number(p.step) || 0)) % count : 0;
  // Before the game sets it (in the editor), what shows at the start.
  const shown = new Set(
    (typeof p[SHOWN] === "string" ? p[SHOWN] : shownAt(animations, current.name, 0, 0)).split("\n"),
  );
  const image = String(p.image ?? "");
  return (
    <span
      role="img"
      aria-label={name}
      className="relative block"
      style={{
        width: size,
        height: size,
        transform: p.flipX ? "scaleX(-1)" : undefined,
        imageRendering: p.smoothing === false ? "pixelated" : undefined,
      }}
    >
      {image && <FrameImg src={image} shown={!count} size={size} />}
      {animations.flatMap((a) =>
        a.frames.map((src, i) => (
          <FrameImg
            key={frameKey(a.name, i)}
            src={src}
            shown={a === current ? i === at : shown.has(frameKey(a.name, i))}
            size={size}
          />
        )),
      )}
      {animations.flatMap((a) =>
        a.layers.flatMap((layer, l) =>
          layerImages(layer).map((src) => (
            <FrameImg
              key={layerKey(a.name, l, src)}
              src={src}
              shown={shown.has(layerKey(a.name, l, src))}
              size={size}
            />
          )),
        ),
      )}
    </span>
  );
}

export function ShapeBody({ p }: { p: Record<string, PropValue> }) {
  const ref = String(p.image ?? "");
  const image = useTileUrl(ref, useAssetUrl(ref));
  return (
    <span
      data-body
      className={cn("block", p.shape === "circle" && "rounded-full")}
      style={{
        width: Number(p.width),
        height: Number(p.height),
        backgroundColor: String(p.color),
        ...(p.shape !== "circle" &&
          Number(p.borderRadius) > 0 && { borderRadius: Number(p.borderRadius) }),
        ...(image && {
          backgroundImage: `url("${image}")`,
          backgroundSize: "auto 100%",
          backgroundRepeat: "repeat-x",
          imageRendering: p.smoothing === false ? "pixelated" : undefined,
        }),
      }}
    />
  );
}

/** A mask's shape while editing; playing, only what's inside it shows. */
export function MaskBody({ p }: { p: Record<string, PropValue> }) {
  const zoom = useContext(ViewZoom);
  return (
    <span
      data-body
      className={cn("block border-dashed border-info/70", p.shape === "circle" && "rounded-full")}
      style={{
        width: Number(p.width),
        height: Number(p.height),
        borderWidth: 1 / (zoom || 1),
        ...(p.shape !== "circle" && { borderRadius: Number(p.borderRadius) }),
      }}
    />
  );
}
