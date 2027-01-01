import { useState } from "react";
import { Button } from "@sprocket/ui/chrome/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@sprocket/ui/chrome/dialog";
import { ImageCropper, ImageCropperView, type ImageCrop } from "@sprocket/ui/chrome/image-cropper";
import { ToggleGroup, ToggleGroupItem } from "@sprocket/ui/chrome/toggle-group";
import type { Box } from "@sprocket/ui/lib/canvas-box";
import { useCheckerStyle } from "./checkerStyle.ts";

const RATIOS = [
  { label: "Free", ratio: undefined },
  { label: "Square", ratio: 1 },
  { label: "4:3", ratio: 4 / 3 },
  { label: "16:9", ratio: 16 / 9 },
];

/** Crops a picture to a box in its own pixels. Growing it is the Canvas Size tool's. */
export function CropDialog({
  src,
  start,
  pixelated,
  onCrop,
  onClose,
}: {
  src: string;
  /** What to begin with, like the selection. */
  start?: Box | null;
  pixelated?: boolean;
  onCrop: (box: Box) => void;
  onClose: () => void;
}) {
  const [ratio, setRatio] = useState(RATIOS[0]!);
  const [crop, setCrop] = useState<ImageCrop | undefined>(
    start ? { x: start.x, y: start.y, width: start.w, height: start.h } : undefined,
  );
  const checker = useCheckerStyle();
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Crop Picture</DialogTitle>
        </DialogHeader>
        <ToggleGroup
          aria-label="Aspect Ratio"
          variant="outline"
          size="sm"
          value={[ratio.label]}
          onValueChange={([label]) => {
            const next = RATIOS.find((r) => r.label === label);
            if (next) setRatio(next);
          }}
        >
          {RATIOS.map(({ label }) => (
            <ToggleGroupItem key={label} value={label}>
              {label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <ImageCropper
          aria-label="Picture"
          src={src}
          pixelated={pixelated}
          aspectRatio={ratio.ratio}
          crop={crop}
          onCropChange={setCrop}
        >
          <ImageCropperView alt="" style={checker} />
        </ImageCropper>
        <DialogFooter className="items-center">
          <span className="mr-auto text-muted-fg tabular-nums">
            {crop && `${crop.width}×${crop.height}`}
          </span>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabledWhy={!crop ? "Drag over the part to keep" : undefined}
            onClick={() => {
              if (crop) onCrop({ x: crop.x, y: crop.y, w: crop.width, h: crop.height });
              onClose();
            }}
          >
            Crop
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
