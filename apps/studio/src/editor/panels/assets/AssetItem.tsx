import { RowListItem } from "@sprocket/ui/chrome/row-list";
import { cn } from "@sprocket/ui/lib/utils";
import { PointerHint } from "../../../ui/Hint.tsx";
import { RenameInput } from "../fileParts.tsx";
import { useDropMark, useLifted } from "./assetPicks.ts";
import type { AssetsContext } from "./assetsContext.ts";
import { ROW, TILE, TILE_ART } from "./layout.ts";

type ItemProps = Omit<React.ComponentProps<typeof RowListItem>, "value" | "children">;

/** One thing in Assets, as a row or a tile. */
export function AssetItem({
  ctx,
  id,
  name,
  shownName = name,
  rename,
  art,
  corner,
  note,
  end,
  mono,
  className,
  onOpen,
  markId = id,
  ...props
}: {
  ctx: AssetsContext;
  id: string;
  name: string;
  /** The name with its extension. */
  shownName?: string;
  rename?: { problem: (name: string) => string | undefined; save: (name: string) => void };
  art: React.ReactNode;
  /** Over a tile, and beside a row's name. */
  corner?: React.ReactNode;
  /** Under a tile's name, and after a row's. */
  note?: React.ReactNode;
  /** At the end of a row. Tiles don't show it. */
  end?: React.ReactNode;
  mono?: boolean;
  onOpen?: () => void;
  /** What a drop marks, when it isn't the item's id. */
  markId?: string;
} & ItemProps) {
  const { grid, renaming, setRenaming } = ctx;
  const mark = useDropMark(markId, grid);
  const dim = useLifted(id);
  const label =
    rename && renaming === id ? (
      <RenameInput
        name={name}
        problem={rename.problem}
        onDone={(next) => {
          if (next !== null) rename.save(next);
          setRenaming(null);
        }}
      />
    ) : (
      <PointerHint whenCut label={shownName}>
        <span className={cn("truncate", mono && "font-mono", grid && "w-full text-center")}>
          {shownName}
        </span>
      </PointerHint>
    );
  return (
    <RowListItem
      value={id}
      label={shownName}
      data-id={id}
      role="option"
      onDoubleClick={() => renaming !== id && onOpen?.()}
      {...props}
      className={cn(
        grid ? TILE : ROW,
        "data-picked:bg-accent data-picked:text-accent-fg not-data-picked:hover:bg-accent/60",
        className,
        mark,
        dim && "opacity-50",
      )}
    >
      {grid ? (
        <>
          <span className={cn(TILE_ART, "relative")}>{art}</span>
          {corner}
          {label}
          {note}
        </>
      ) : (
        <>
          {art}
          {label}
          {corner}
          {note}
          {end}
        </>
      )}
    </RowListItem>
  );
}
