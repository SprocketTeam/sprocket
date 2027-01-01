import { cn } from "@sprocket/ui/lib/utils";
import { formatSize } from "../../../project/assets.ts";
import type { Asset } from "../../../project/model.ts";
import { formatDuration, useSoundDuration } from "../../../ui/soundPreview.ts";

export function SoundMeta({ asset, grid }: { asset: Asset; grid?: boolean }) {
  const seconds = useSoundDuration(asset.id);
  const text = seconds === undefined ? formatSize(asset.size) : formatDuration(seconds);
  return (
    <span className={cn("shrink-0 text-2xs text-muted-fg tabular-nums", grid ? "-mt-0.5" : "ml-1")}>
      {text}
    </span>
  );
}
