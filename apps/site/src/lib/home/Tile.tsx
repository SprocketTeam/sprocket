import type { ReactNode } from "react";

/** For a link around a tile. */
export const TILE_LINK = "group block rounded-xl outline-offset-4 focus-visible:outline-2";

/** For a tile's name as its link, which covers the whole tile, when another link is inside. */
export const TILE_NAME_LINK =
  "outline-none after:absolute after:inset-0 after:rounded-xl after:outline-offset-4 focus-visible:after:outline-2";

/** A cover with a name and a few words under it. */
export function Tile({
  cover,
  name,
  badge,
  children,
}: {
  cover: ReactNode;
  name: ReactNode;
  badge?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div>
      <div className="overflow-hidden rounded-xl">{cover}</div>
      <div className="mt-3 flex items-center gap-2">
        <h3 className="truncate font-heading font-medium decoration-fg/40 underline-offset-4 group-hover:underline">
          {name}
        </h3>
        {badge}
      </div>
      {children}
    </div>
  );
}
