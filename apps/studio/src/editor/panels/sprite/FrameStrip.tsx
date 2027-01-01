import { RiAddLine, RiDeleteBinLine, RiFileCopyLine, RiGhostLine } from "@remixicon/react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@sprocket/ui/lib/utils";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@sprocket/ui/chrome/context-menu";
import { Toggle } from "@sprocket/ui/chrome/toggle";
import { Toolbar, ToolbarButton } from "@sprocket/ui/chrome/toolbar";
import { assetRef, getAssetBytes } from "../../../project/assets.ts";
import { locateNode, type Asset } from "../../../project/model.ts";
import { makePixels } from "../../../project/sheetCutter.ts";
import { store } from "../../../project/store.ts";
import { emptyDoc, writeSvg } from "../../../project/vector.ts";
import { AssetImg } from "../../../ui/AssetImg.tsx";
import { Hint } from "../../../ui/Hint.tsx";
import { pngBlob } from "./bitmapImage.ts";
import { FrameOrder, FrameOrderItem } from "./frameOrder.ts";
import {
  addFrame,
  frameAssetId,
  framesIn,
  reorderedFrames,
  withoutFrame,
  type FramesOf,
} from "./frames.ts";
import { isSvg, showImage } from "./pickedImage.ts";
import { onionSkin } from "./spriteSession.ts";

/** The pictures' natural size, for a blank frame like the one shown. */
async function sizeOf(blob: Blob) {
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return { width: image.naturalWidth || 32, height: image.naturalHeight || 32 };
  } catch {
    return { width: 32, height: 32 };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** The animation's frames under the picture: open one, drag them into order, add, or delete. */
export function FrameStrip({ frames, asset }: { frames: FramesOf; asset: Asset }) {
  const onion = onionSkin.useValue();
  const list = useRef<HTMLDivElement>(null);
  const shown = assetRef(asset.id);
  // The same picture can be in it twice, so a frame's key has which one it is.
  const keys = frames.refs.map(
    (ref, i) => `${ref}#${frames.refs.slice(0, i).filter((r) => r === ref).length}`,
  );
  // The one last opened here, for a picture that's in it more than once.
  const [opened, setOpened] = useState<string>();
  const again = opened ? keys.indexOf(opened) : -1;
  const at = again >= 0 && frames.refs[again] === shown ? again : frames.refs.indexOf(shown);
  const node = () => locateNode(store.state.project, frames.animation)?.node;

  useEffect(() => {
    list.current
      ?.querySelector("[aria-current=true]")
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [shown]);

  const add = async (blank: boolean) => {
    const bytes = await getAssetBytes(store.state.workspace, asset.id);
    if (!bytes) return;
    let blob = new Blob([bytes], { type: asset.type });
    if (blank) {
      const { width, height } = await sizeOf(blob);
      blob = isSvg(asset)
        ? new Blob([writeSvg(emptyDoc(width, height))], { type: asset.type })
        : await pngBlob(makePixels(width, height));
    }
    const near = blank && !isSvg(asset) ? { ...asset, type: "image/png" } : asset;
    const id = await addFrame(frames.animation, frames.places[Math.max(0, at)]!, near, blob);
    if (id) showImage(id);
  };
  const remove = (i: number) => {
    const animation = node();
    if (!animation) return;
    store.setProps(animation.id, withoutFrame(animation.props, frames.places[i]!));
    const next = frames.refs[i + 1] ?? frames.refs[i - 1];
    const id = i === at && next ? frameAssetId(next) : undefined;
    if (id) showImage(id);
  };
  const reorder = (order: string[]) => {
    const animation = node();
    if (!animation) return;
    const places = framesIn(animation).places;
    store.setProp(
      animation.id,
      "frames",
      reorderedFrames(
        animation.props,
        places,
        order.map((key) => keys.indexOf(key)),
      ),
    );
  };

  return (
    <div className="flex h-14 shrink-0 items-center gap-2 border-t bg-card px-2">
      <span className="hidden max-w-24 truncate font-medium @lg:block">{frames.name}</span>
      <FrameOrder
        ref={list}
        order={keys}
        onOrderChange={reorder}
        aria-label="Frames"
        className="flex min-w-0 flex-1 items-center gap-1 scroll-fade-x scrollbar-none overflow-x-auto py-1"
      >
        {({ order }) =>
          order.map((key, i) => {
            const ref = key.slice(0, key.lastIndexOf("#"));
            const current = key === keys[at];
            const open = () => {
              setOpened(key);
              const id = frameAssetId(ref);
              if (id) showImage(id);
            };
            return (
              <ContextMenu key={key}>
                <ContextMenuTrigger
                  render={
                    <FrameOrderItem
                      value={key}
                      aria-label={`Frame ${i + 1}`}
                      aria-current={current}
                      className={cn(
                        "relative size-11 shrink-0 overflow-hidden rounded-sm border bg-muted outline-none focus-visible:ring-2 focus-visible:ring-ring data-moving:opacity-40",
                        current
                          ? "border-info ring-1 ring-info"
                          : "border-fg/20 hover:border-fg/40",
                      )}
                      onClick={open}
                    />
                  }
                >
                  <AssetImg
                    src={ref}
                    alt=""
                    draggable={false}
                    className="pointer-events-none size-full object-contain p-0.5"
                    style={{ imageRendering: "pixelated" }}
                  />
                  <span className="pointer-events-none absolute right-0 bottom-0 rounded-tl-sm bg-card/80 px-0.5 text-2xs leading-3 text-muted-fg tabular-nums">
                    {i + 1}
                  </span>
                </ContextMenuTrigger>
                <ContextMenuContent>
                  <ContextMenuItem onClick={open}>Open</ContextMenuItem>
                  <ContextMenuItem variant="destructive" onClick={() => remove(keys.indexOf(key))}>
                    Delete Frame
                  </ContextMenuItem>
                </ContextMenuContent>
              </ContextMenu>
            );
          })
        }
      </FrameOrder>
      <Toolbar aria-label="Frame actions" className="shrink-0 gap-0">
        <ToolbarButton
          size="icon-sm"
          variant="ghost"
          aria-label="New Frame"
          tooltip="New Frame"
          onClick={() => void add(true)}
        >
          <RiAddLine />
        </ToolbarButton>
        <ToolbarButton
          size="icon-sm"
          variant="ghost"
          aria-label="Duplicate Frame"
          tooltip="Duplicate Frame"
          onClick={() => void add(false)}
        >
          <RiFileCopyLine />
        </ToolbarButton>
        <ToolbarButton
          size="icon-sm"
          variant="ghost"
          aria-label="Delete Frame"
          tooltip="Delete Frame"
          disabledWhy={at < 0 ? "No frame is open." : undefined}
          onClick={() => remove(at)}
        >
          <RiDeleteBinLine />
        </ToolbarButton>
        <Hint label={onion ? "Onion Skin (on)" : "Onion Skin (off)"}>
          <Toggle size="sm" aria-label="Onion Skin" pressed={onion} onPressedChange={onionSkin.set}>
            <RiGhostLine />
          </Toggle>
        </Hint>
      </Toolbar>
    </div>
  );
}
