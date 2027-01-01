import { cn } from "@sprocket/ui/lib/utils";
import { useCheckerStyle } from "./checkerStyle.ts";
import { recentColors } from "./spriteSession.ts";

/** Colors to paint with: the picture's own, and the ones used lately. */
export function Swatches({
  colors,
  color,
  onPick,
}: {
  colors: string[];
  color: string | undefined;
  onPick: (color: string) => void;
}) {
  const recent = recentColors.useValue().filter((c) => !colors.includes(c));
  return (
    <div className="flex shrink-0 flex-col gap-1.5 border-b p-2">
      {/*<span className="font-medium">Color Swatches</span>*/}
      {colors.length + recent.length === 0 ? (
        <span className="text-muted-fg">No colors</span>
      ) : (
        [colors, recent].map(
          (row, i) =>
            row.length > 0 && (
              <div
                key={i}
                role="group"
                aria-label={i ? "Recent Colors" : "Colors in the Picture"}
                className="grid grid-cols-10 gap-0.5"
              >
                {row.map((c) => (
                  <Swatch key={c} color={c} on={c === color} onPick={onPick} />
                ))}
              </div>
            ),
        )
      )}
    </div>
  );
}

function Swatch({
  color,
  on,
  onPick,
}: {
  color: string;
  on: boolean;
  onPick: (color: string) => void;
}) {
  const checker = useCheckerStyle(8);
  return (
    <button
      type="button"
      aria-label={color}
      aria-pressed={on}
      className={cn(
        "aspect-square overflow-hidden rounded-[3px] outline-none focus-visible:ring-2 focus-visible:ring-ring",
        on ? "ring-2 ring-fg" : "ring-1 ring-fg/20 hover:ring-fg/60",
      )}
      style={color.length > 7 ? checker : undefined}
      onClick={() => onPick(color)}
    >
      <span className="block size-full" style={{ background: color }} />
    </button>
  );
}
