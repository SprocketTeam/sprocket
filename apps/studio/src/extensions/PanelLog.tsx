import { RiArrowDownLine, RiArrowUpLine } from "@remixicon/react";
import type { LogItem } from "@sprocket/lang";
import { Input } from "@sprocket/ui/chrome/input";
import { cn } from "@sprocket/ui/lib/utils";
import { useState } from "react";
import { TONE_TEXT } from "./tones.ts";

const clock = new Intl.DateTimeFormat(undefined, {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

const matches = (item: LogItem, query: string) =>
  [item.label, item.text, item.detail].some((part) => part?.toLowerCase().includes(query));

export function PanelLog({
  items,
  children,
}: {
  items: LogItem[];
  /** Beside the filter. */
  children?: React.ReactNode;
}) {
  const [filter, setFilter] = useState("");
  const query = filter.trim().toLowerCase();
  const shown = query ? items.filter((item) => matches(item, query)) : items;
  return (
    <div className="grid min-w-0 gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          placeholder="Filter"
          aria-label="Filter"
          className="h-7 max-w-64 text-xs"
        />
        {children}
      </div>
      {shown.length === 0 ? (
        <p className="text-xs text-muted-fg">{query ? "No matches" : "Nothing yet"}</p>
      ) : (
        <ul className="divide-y rounded-md border text-xs">
          {shown.map((item, i) => (
            <li key={i} className="flex min-w-0 items-baseline gap-2 px-2 py-1">
              {item.time !== undefined && (
                <span className="shrink-0 text-muted-fg tabular-nums">
                  {clock.format(item.time)}
                </span>
              )}
              {item.way && (
                <span
                  role="img"
                  aria-label={item.way === "in" ? "Received" : "Sent"}
                  className={cn(
                    "shrink-0 self-center",
                    item.way === "in" ? "text-success" : "text-info",
                  )}
                >
                  {item.way === "in" ? (
                    <RiArrowDownLine className="size-3.5" />
                  ) : (
                    <RiArrowUpLine className="size-3.5" />
                  )}
                </span>
              )}
              {item.label && <span className="shrink-0 text-muted-fg">{item.label}</span>}
              <span className={cn("shrink-0", item.tone && TONE_TEXT[item.tone])}>{item.text}</span>
              {item.count !== undefined && item.count > 1 && (
                <span className="shrink-0 text-muted-fg tabular-nums">×{item.count}</span>
              )}
              {item.detail && (
                <span className="ml-auto min-w-0 truncate text-muted-fg">{item.detail}</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
