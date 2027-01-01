import { cn } from "@sprocket/ui/lib/utils";
import type { BlockStyle, EditorTheme } from "../settings/themes.ts";

/** A tiny editor in a theme's colors: activity bar, sidebar, tabs and a couple of blocks. */
export function ThemeSwatch({
  editor,
  blocks,
  className,
}: {
  editor: EditorTheme;
  blocks: BlockStyle;
  className?: string;
}) {
  const c = editor.colors;
  const hat = blocks.categories.event;
  const stack = blocks.categories.looks;
  const reporter = blocks.categories.operator;
  const stroke = blocks.base === "dark" ? 0.6 : 0.4;
  return (
    <svg
      viewBox="0 0 64 40"
      role="img"
      aria-label={`${editor.label} with ${blocks.label} blocks`}
      className={cn("h-5 w-8 shrink-0 rounded-[3px] ring-1 ring-fg/15", className)}
    >
      <rect width="64" height="40" fill={c.background} />
      <rect width="5" height="40" fill={c.card} />
      <rect x="1.5" y="3" width="2" height="2" rx="0.5" fill={c.fg} />
      <rect x="1.5" y="8" width="2" height="2" rx="0.5" fill={c["muted-fg"]} />
      <rect x="5" width="14" height="40" fill={c.card} />
      <rect x="5" y="9" width="14" height="4" fill={c.accent} />
      <rect x="7" y="4" width="8" height="1.2" rx="0.6" fill={c["muted-fg"]} />
      <rect x="7" y="10.4" width="9" height="1.2" rx="0.6" fill={c.fg} />
      <rect x="7" y="16" width="7" height="1.2" rx="0.6" fill={c["muted-fg"]} />
      <rect x="7" y="20" width="8" height="1.2" rx="0.6" fill={c["muted-fg"]} />
      <rect x="19" width="45" height="6" fill={c.card} />
      <rect x="19" width="16" height="6" fill={c.background} />
      <rect x="22" y="2.4" width="9" height="1.2" rx="0.6" fill={c.fg} />
      <rect x="37" y="2.4" width="8" height="1.2" rx="0.6" fill={c["muted-fg"]} />
      <rect x="18.75" width="0.5" height="40" fill={c.border} />
      <rect x="19" y="5.75" width="45" height="0.5" fill={c.border} />
      <path
        d="M24 15 q0-4 6-4 q6 0 6 3 h14 a1.5 1.5 0 0 1 1.5 1.5 v4 a1.5 1.5 0 0 1-1.5 1.5 h-24.5 a1.5 1.5 0 0 1-1.5-1.5z"
        fill={hat.primary}
        stroke={hat.tertiary}
        strokeWidth={stroke}
      />
      <rect x="27" y="16.4" width="10" height="1.4" rx="0.7" fill={blocks.text} />
      <rect
        x="24"
        y="21"
        width="30"
        height="7"
        rx="1.5"
        fill={stack.primary}
        stroke={stack.tertiary}
        strokeWidth={stroke}
      />
      <rect x="27" y="23.8" width="7" height="1.4" rx="0.7" fill={blocks.text} />
      <rect
        x="37"
        y="22.5"
        width="14"
        height="4"
        rx="2"
        fill={reporter.primary}
        stroke={reporter.tertiary}
        strokeWidth={stroke}
      />
      <rect x="40" y="23.8" width="8" height="1.4" rx="0.7" fill={blocks.text} />
      <rect x="0" y="37" width="64" height="3" fill={c.card} />
      <rect x="0" y="36.75" width="64" height="0.5" fill={c.border} />
    </svg>
  );
}
