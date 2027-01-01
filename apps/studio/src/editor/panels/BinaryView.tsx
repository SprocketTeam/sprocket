import { RiFileLine } from "@remixicon/react";
import { useState } from "react";
import { cn } from "@sprocket/ui/lib/utils";
import { formatSize } from "../../project/assets.ts";
import { useCheckerStyle } from "./sprite/checkerStyle.ts";

/** An image on the Sprite Editor's checkerboard, with its pixel size. */
export function CheckeredImage({
  src,
  alt,
  side,
  note,
  className,
}: {
  src: string | undefined;
  alt: string;
  side?: number;
  note?: string;
  className?: string;
}) {
  const checker = useCheckerStyle(8);
  const [natural, setNatural] = useState<{ w: number; h: number; src: string } | null>(null);
  const shown = natural?.src === src ? natural : null;
  const dims = side ? `${side} × ${side}` : shown && `${shown.w} × ${shown.h}`;
  return (
    <div className={cn("flex flex-col items-center gap-2", className)}>
      <div className="shadow-sm ring-1 ring-border" style={checker}>
        {src ? (
          <img
            src={src}
            alt={alt}
            draggable={false}
            onLoad={(e) =>
              setNatural({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight, src })
            }
            className="block max-w-none object-contain"
            style={side ? { width: side, height: side } : undefined}
          />
        ) : (
          <div className="size-16" />
        )}
      </div>
      <span className="text-xs text-muted-fg tabular-nums">
        {[dims, note].filter(Boolean).join(" · ")}
      </span>
    </div>
  );
}

/** A file that isn't text or a picture: its name, size, and type. */
export function BinaryFileView({
  title = "Binary file",
  name,
  size,
  type,
}: {
  title?: string;
  name: string;
  size?: number;
  type: string;
}) {
  return (
    <div className="flex min-h-full min-w-full items-center justify-center p-4">
      <div className="flex max-w-full flex-col items-center gap-2 text-center">
        <RiFileLine className="size-8 text-muted-fg" />
        <p className="text-sm font-medium">{title}</p>
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 text-left text-xs">
          <dt className="text-muted-fg">Name</dt>
          <dd className="truncate font-mono">{name}</dd>
          {size !== undefined && (
            <>
              <dt className="text-muted-fg">Size</dt>
              <dd className="tabular-nums">{formatSize(size)}</dd>
            </>
          )}
          <dt className="text-muted-fg">Type</dt>
          <dd className="truncate font-mono">{type}</dd>
        </dl>
      </div>
    </div>
  );
}
