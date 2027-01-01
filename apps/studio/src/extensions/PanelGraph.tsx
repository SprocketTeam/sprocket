import type { PanelNode, PanelTone } from "@sprocket/lang";
import { cn } from "@sprocket/ui/lib/utils";
import { layOut, NODE_HEIGHT, NODE_WIDTH } from "./graphLayout.ts";
import { PANEL_ICONS } from "./icons.ts";
import { TONE_TEXT } from "./tones.ts";

const LINE: Record<PanelTone, string> = {
  success: "stroke-success",
  info: "stroke-info",
  warning: "stroke-warning",
};

/** Things in columns with lines between them. A line gets thick while something crosses it. */
export function PanelGraph({ node }: { node: Extract<PanelNode, { type: "graph" }> }) {
  const { width, height, nodes, links } = layOut(node.nodes, node.links);
  return (
    <figure aria-label={node.label} className="-mx-4 overflow-x-auto px-4 py-1">
      <div className="relative" style={{ width, height }}>
        <svg
          aria-hidden
          width={width}
          height={height}
          className="absolute inset-0 overflow-visible"
        >
          {links.map(({ link, path }, i) => (
            <path
              key={i}
              d={path}
              fill="none"
              strokeDasharray={link.dashed ? "4 4" : undefined}
              className={cn(
                "motion-safe:transition-[stroke-width,opacity]",
                link.tone ? LINE[link.tone] : "stroke-muted-fg",
                link.active ? "stroke-3" : "stroke-[1.5] opacity-60",
              )}
            />
          ))}
        </svg>
        {links.map(
          ({ link, middle }, i) =>
            link.label && (
              <span
                key={i}
                className="absolute -translate-1/2 rounded-sm bg-background px-1 text-2xs whitespace-nowrap text-muted-fg tabular-nums"
                style={{ left: middle.x, top: middle.y }}
              >
                {link.label}
              </span>
            ),
        )}
        {nodes.map(({ node: item, x, y }) => {
          const Icon = item.icon && PANEL_ICONS[item.icon];
          return (
            <div
              key={item.id}
              className="absolute flex items-center gap-2 rounded-md border bg-card px-2.5 text-card-fg"
              style={{ left: x, top: y, width: NODE_WIDTH, height: NODE_HEIGHT }}
            >
              {Icon && (
                <Icon
                  className={cn(
                    "size-4 shrink-0",
                    item.tone ? TONE_TEXT[item.tone] : "text-muted-fg",
                  )}
                />
              )}
              <span className="grid min-w-0">
                <span className="truncate text-xs font-medium">{item.label}</span>
                {item.detail && (
                  <span className="truncate text-2xs text-muted-fg">{item.detail}</span>
                )}
              </span>
            </div>
          );
        })}
      </div>
    </figure>
  );
}
