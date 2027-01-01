import { RiArrowDownLine, RiArrowUpLine, RiEqualLine } from "@remixicon/react";
import { useId, useState, type PointerEvent } from "react";
import { changeOf, counted, dateOf, topOf, type Series } from "./series.ts";

const WAYS = { 1: RiArrowUpLine, 0: RiEqualLine, [-1]: RiArrowDownLine };

/** A total, how it changed, and a bar for each day. */
export function DayChart({
  title,
  one,
  color,
  series,
  first,
}: {
  title: string;
  /** What it counts, like "view". */
  one: string;
  /** A `fill-*` class. */
  color: string;
  series: Series;
  first: number;
}) {
  const id = useId();
  const [at, setAt] = useState<number | null>(null);
  const { days, total } = series;
  const change = changeOf(series, days.length);
  const Way = WAYS[change.way];
  const top = topOf(days);
  const step = 100 / days.length;
  const marks = [0, Math.floor((days.length - 1) / 2), days.length - 1];

  const point = (event: PointerEvent<HTMLElement>) => {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    const day = Math.floor(((event.clientX - left) / width) * days.length);
    setAt(Math.min(days.length - 1, Math.max(0, day)));
  };

  return (
    <section
      aria-labelledby={id}
      className="grid min-w-0 content-start gap-4 rounded-xl bg-card p-4"
    >
      <div className="grid gap-1">
        <h2 id={id} className="text-sm font-medium">
          {title}
        </h2>
        <p className="font-heading text-3xl font-semibold tracking-tight tabular-nums">
          {total.toLocaleString("en-US")}
        </p>
        <p className="flex items-center gap-1 text-xs text-muted-fg">
          <Way aria-hidden="true" className="size-3.5 shrink-0" />
          {change.text}
        </p>
      </div>
      <figure className="grid gap-1.5" aria-label={`${title} each day`}>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 text-xs text-muted-fg tabular-nums">
          <div
            aria-hidden="true"
            className="relative h-36 touch-pan-y"
            onPointerMove={point}
            onPointerDown={point}
            onPointerLeave={() => setAt(null)}
          >
            <svg className="size-full overflow-visible">
              {[0, 50, 100].map((y) => (
                <line
                  key={y}
                  x1="0"
                  x2="100%"
                  y1={`${y}%`}
                  y2={`${y}%`}
                  className="stroke-border"
                  shapeRendering="crispEdges"
                />
              ))}
              {at !== null && (
                <rect
                  x={`${at * step}%`}
                  width={`${step}%`}
                  height="100%"
                  className="fill-accent"
                />
              )}
              {days.map(
                (count, day) =>
                  count > 0 && (
                    <rect
                      key={day}
                      x={`${(day + 0.14) * step}%`}
                      width={`${0.72 * step}%`}
                      y={`${100 - (count / top) * 100}%`}
                      height={`${(count / top) * 100}%`}
                      rx={days.length > 40 ? 1 : 2}
                      className={color}
                    />
                  ),
              )}
            </svg>
            {at !== null && (
              <div
                // It stays inside the chart, on the side with room.
                style={
                  at < days.length / 2
                    ? { left: `${at * step}%` }
                    : { right: `${100 - (at + 1) * step}%` }
                }
                className="pointer-events-none absolute -top-2 -translate-y-full rounded-md bg-tooltip px-2.5 py-1.5 whitespace-nowrap text-tooltip-fg shadow-md inset-ring inset-ring-fg/10"
              >
                <span className="font-medium">{counted(days[at]!, one)}</span> {dateOf(first + at)}
              </div>
            )}
          </div>
          <div aria-hidden="true" className="-my-2 flex flex-col justify-between text-right">
            <span>{top.toLocaleString("en-US")}</span>
            <span>{(top / 2).toLocaleString("en-US")}</span>
            <span>0</span>
          </div>
          <div aria-hidden="true" className="flex justify-between">
            {marks.map((day) => (
              <span key={day}>{dateOf(first + day)}</span>
            ))}
          </div>
        </div>
        <table className="sr-only">
          <caption>{title} each day</caption>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">{title}</th>
            </tr>
          </thead>
          <tbody>
            {days.map((count, day) => (
              <tr key={day}>
                <th scope="row">{dateOf(first + day, "long")}</th>
                <td>{count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </figure>
    </section>
  );
}
