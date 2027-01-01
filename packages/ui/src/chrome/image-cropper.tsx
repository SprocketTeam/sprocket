import type * as React from "react";
import {
  RiAnticlockwise2Line,
  RiClockwise2Line,
  RiFlipHorizontalLine,
  RiFlipVerticalLine,
} from "@remixicon/react";
import {
  createImageCropperController,
  type ImageCrop,
  ImageCropperFlip as FlipPrimitive,
  ImageCropperGrid as GridPrimitive,
  ImageCropperHandle as HandlePrimitive,
  ImageCropperImage as ImagePrimitive,
  ImageCropper as RootPrimitive,
  ImageCropperRotate as RotatePrimitive,
  ImageCropperSelection as SelectionPrimitive,
  ImageCropperViewport as ViewportPrimitive,
  ImageCropperZoom as ZoomPrimitive,
} from "@ui-sdk/react/image-cropper";
import { cropImage } from "@ui-sdk/react/image";
import { cn } from "@sprocket/ui/lib/utils";
import { Button } from "./button.tsx";

const HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"] as const;

/** A crop is always in whole pixels of the image, so `pixelated` only changes how far it goes: to a
 * single pixel, with no smoothing. */
function ImageCropper({
  className,
  pixelated,
  maxZoom = pixelated ? 16384 : undefined,
  ...props
}: React.ComponentProps<typeof RootPrimitive> & { pixelated?: boolean }) {
  return (
    <RootPrimitive
      data-pixelated={pixelated || undefined}
      maxZoom={maxZoom}
      className={cn("group/cropper flex w-full flex-col gap-3", className)}
      {...props}
    />
  );
}

/** The image with its selection. `handles` are the edges and corners to resize by, in a box. */
function ImageCropperView({
  alt,
  handles = HANDLES,
  grid = true,
  className,
  children,
  ...props
}: Omit<React.ComponentProps<typeof ViewportPrimitive>, "children"> & {
  alt: string;
  handles?: readonly (typeof HANDLES)[number][];
  grid?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <ViewportPrimitive
      className={cn(
        "aspect-(--image-cropper-aspect-ratio) max-h-[60dvh] min-h-40 w-full rounded-lg bg-muted p-3 data-disabled:opacity-50 data-[mode=frame]:aspect-square data-[mode=frame]:p-6",
        className,
      )}
      {...props}
    >
      <ImagePrimitive
        alt={alt}
        className="block size-full object-contain group-data-pixelated/cropper:[image-rendering:pixelated]"
      />
      <SelectionPrimitive className="shadow-[0_0_0_100vmax_--alpha(black/55%)] outline-1 outline-white data-[shape=circle]:rounded-full focus-visible:outline-2 focus-visible:outline-ring">
        {grid && (
          <GridPrimitive className="invisible rounded-[inherit] data-dragging:visible">
            <span className="absolute inset-y-0 left-1/3 w-1/3 border-x border-white/60" />
            <span className="absolute inset-x-0 top-1/3 h-1/3 border-y border-white/60" />
          </GridPrimitive>
        )}
      </SelectionPrimitive>
      {handles.map((position) => (
        <HandlePrimitive
          key={position}
          position={position}
          className="size-6 -translate-1/2 outline-none after:absolute after:top-1/2 after:left-1/2 after:size-2.5 after:-translate-1/2 after:rounded-xs after:bg-white after:ring-1 after:ring-black/40 focus-visible:after:ring-2 focus-visible:after:ring-ring pointer-coarse:size-11"
        />
      ))}
      {children}
    </ViewportPrimitive>
  );
}

function ImageCropperZoom({ className, ...props }: React.ComponentProps<typeof ZoomPrimitive>) {
  return (
    <ZoomPrimitive
      className={cn(
        "h-6 min-w-0 flex-1 cursor-pointer accent-primary outline-none focus-visible:ring-2 focus-visible:ring-ring/30 disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}

/** Rotate Left, because ui-sdk's own button only turns to the right. */
function RotateLeft({ controller }: { controller: ImageCropperController }) {
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Rotate Left"
      onClick={() => controller.rotate(-1)}
    >
      <RiAnticlockwise2Line />
    </Button>
  );
}

function ImageCropperRotate(props: React.ComponentProps<typeof RotatePrimitive>) {
  return (
    <RotatePrimitive
      aria-label="Rotate Right"
      render={<Button variant="ghost" size="icon" />}
      {...props}
    >
      {props.children ?? <RiClockwise2Line />}
    </RotatePrimitive>
  );
}

function ImageCropperFlip({
  direction = "horizontal",
  ...props
}: React.ComponentProps<typeof FlipPrimitive>) {
  const across = direction === "horizontal";
  return (
    <FlipPrimitive
      direction={direction}
      aria-label={across ? "Flip Horizontal" : "Flip Vertical"}
      render={<Button variant="ghost" size="icon" />}
      {...props}
    >
      {props.children ?? (across ? <RiFlipHorizontalLine /> : <RiFlipVerticalLine />)}
    </FlipPrimitive>
  );
}

/** Zoom, rotate, and flip in one row. A frame needs the zoom, because it has no handles. */
function ImageCropperControls({
  zoom = true,
  controller,
  className,
  children,
  ...props
}: React.ComponentProps<"div"> & { zoom?: boolean; controller?: ImageCropperController }) {
  return (
    <div className={cn("flex items-center gap-1", className)} {...props}>
      {zoom && <ImageCropperZoom className="mr-2" />}
      {controller && <RotateLeft controller={controller} />}
      <ImageCropperRotate />
      <ImageCropperFlip />
      <ImageCropperFlip direction="vertical" />
      {children}
    </div>
  );
}

type ImageCropperController = ReturnType<typeof createImageCropperController>;

export {
  createImageCropperController,
  cropImage,
  ImageCropper,
  ImageCropperControls,
  ImageCropperFlip,
  ImageCropperRotate,
  ImageCropperView,
  ImageCropperZoom,
  type ImageCrop,
  type ImageCropperController,
};
