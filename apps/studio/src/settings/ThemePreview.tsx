import { useId } from "react";
import { cn } from "@sprocket/ui/lib/utils";
import type { BlockCategory, BlockStyle, EditorTheme } from "./themes.ts";

const FILES = [
  { name: "Scenes", depth: 0 },
  { name: "Main", depth: 1 },
  { name: "Scripts", depth: 0 },
  { name: "Player", depth: 1, selected: true },
  { name: "Stats", depth: 1 },
];

/** The studio in a theme's colors: title bar, Files, a tab and a script. */
export function ThemePreview({
  editor,
  blocks,
  primary,
  className,
}: {
  editor: EditorTheme;
  blocks: BlockStyle;
  primary?: { fill: string; text: string };
  className?: string;
}) {
  const grid = useId();
  const c = editor.colors;
  const run = primary ?? { fill: c.primary, text: c["primary-fg"] };
  const stroke = blocks.base === "dark" ? 0.8 : 0.5;
  const block = (category: BlockCategory) => ({
    fill: blocks.categories[category].primary,
    stroke: blocks.categories[category].tertiary,
    strokeWidth: stroke,
  });
  const label = { fill: blocks.text, fontSize: 6, fontWeight: 600 };
  // Plain text is drawn as a rounded bar about as long as the word, so the preview stays calm.
  const line = (x: number, baseline: number, text: string, fill: string, size = 6) => (
    <rect
      x={x}
      y={baseline - size * 0.55}
      width={text.length * size * 0.48}
      height={size * 0.42}
      rx={size * 0.21}
      fill={fill}
    />
  );
  const literal = (x: number, y: number, width: number, text: string) => (
    <>
      <rect x={x} y={y} width={width} height={9} rx={4.5} fill={blocks.literal.fill} />
      <text
        x={x + width / 2}
        y={y + 6.6}
        textAnchor="middle"
        fontSize={5.5}
        fill={blocks.literal.text}
      >
        {text}
      </text>
    </>
  );
  return (
    <svg
      viewBox="0 0 320 170"
      role="img"
      aria-label={`${editor.label} with ${blocks.label} blocks`}
      className={cn("block w-full rounded-md ring-1 ring-fg/15 select-none", className)}
    >
      <defs>
        <pattern id={grid} width="10" height="10" patternUnits="userSpaceOnUse">
          <circle cx="5" cy="5" r="0.7" fill={c["canvas-grid"]} />
        </pattern>
      </defs>
      <rect width="320" height="170" fill={c.background} />
      <rect width="320" height="14" fill={c.card} />
      {line(6, 9.6, "File", c.fg)}
      {line(22, 9.6, "Edit", c.fg)}
      {line(38, 9.6, "View", c.fg)}
      <rect x="292" y="2.5" width="22" height="9" rx="2" fill={run.fill} />
      <path d="M295.5 5 v4 l3.4 -2z" fill={run.text} />
      <text x="300.5" y="9.1" fontSize="5.5" fontWeight={600} fill={run.text}>
        Run
      </text>

      <rect y="14" width="92" height="144" fill={c.card} />
      <rect y="21" width="1.5" height="11" fill={c.fg} />
      <rect x="5" y="22.5" width="8" height="8" rx="1.5" fill={c.fg} />
      <rect x="5" y="37.5" width="8" height="8" rx="1.5" fill={c["muted-fg"]} />
      <rect x="5" y="52.5" width="8" height="8" rx="1.5" fill={c["muted-fg"]} />
      <rect x="5" y="145" width="8" height="8" rx="4" fill={c.muted} />
      <rect x="18" y="14" width="0.5" height="144" fill={c.border} />
      {line(24, 25.5, "FILES", c["muted-fg"], 5)}
      {FILES.map((file, i) => (
        <g key={file.name}>
          {file.selected && <rect x="19" y={30 + i * 11} width="73" height="11" fill={c.accent} />}
          {line(26 + file.depth * 7, 37.6 + i * 11, file.name, c.fg)}
        </g>
      ))}
      <rect x="92" y="14" width="0.5" height="144" fill={c.border} />

      <rect x="92.5" y="14" width="227.5" height="12" fill={c.card} />
      <rect x="92.5" y="25.5" width="227.5" height="0.5" fill={c.border} />
      <rect x="92.5" y="14" width="40" height="12" fill={c.background} />
      {line(100, 22, "Player", c.fg)}
      <rect x="132.5" y="14" width="0.5" height="12" fill={c.border} />
      {line(140, 22, "Main", c["muted-fg"])}
      <rect x="92.5" y="26" width="227.5" height="132" fill={`url(#${grid})`} />

      <path
        d="M106 38 c8 -9 26 -9 34 0 H169 a3 3 0 0 1 3 3 v11 a3 3 0 0 1 -3 3 H109 a3 3 0 0 1 -3 -3z"
        {...block("event")}
      />
      <text x="112" y="49" {...label}>
        when Run clicked
      </text>
      <path
        d="M106 55 H146 a3 3 0 0 1 3 3 V68 a3 3 0 0 1 -3 3 H118 V107 H146 a3 3 0 0 1 3 3 V113 a3 3 0 0 1 -3 3 H109 a3 3 0 0 1 -3 -3z"
        {...block("control")}
      />
      <text x="112" y="65.4" {...label}>
        forever
      </text>
      <rect x="118" y="71" width="81" height="18" rx="3" {...block("variable")} />
      <text x="124" y="82.4" {...label}>
        change score by
      </text>
      {literal(177, 75.5, 18, "1")}
      <rect x="118" y="89" width="108" height="18" rx="3" {...block("looks")} />
      <text x="124" y="100.4" {...label}>
        print
      </text>
      <rect x="143" y="91.5" width="79" height="13" rx="6.5" {...block("operator")} />
      <text x="149" y="100.4" {...label}>
        join
      </text>
      {literal(163, 93.5, 28, "Score: ")}
      <rect x="193" y="93.5" width="26" height="9" rx="4.5" {...block("variable")} />
      <text x="206" y="100.1" textAnchor="middle" {...label} fontSize={5.5}>
        score
      </text>

      <rect
        x="176"
        y="44"
        width="60"
        height="28"
        rx="3"
        fill={c.popover}
        stroke={c.border}
        strokeWidth="0.5"
      />
      <rect x="178" y="46" width="56" height="11" rx="2" fill={c.accent} />
      <text x="182" y="53.6" fontSize="5.5" fill={c.fg}>
        Duplicate
      </text>
      <text x="182" y="65.6" fontSize="5.5" fill={c.destructive}>
        Delete Block
      </text>

      <rect y="158" width="320" height="12" fill={c.card} />
      <rect y="158" width="320" height="0.5" fill={c.border} />
      <circle cx="8" cy="164.2" r="2" fill={c.success} />
      {line(13, 166.2, "Success!", c["muted-fg"], 5.5)}
    </svg>
  );
}
