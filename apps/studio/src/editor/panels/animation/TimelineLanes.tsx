import { memo } from "react";
import { cn } from "@sprocket/ui/lib/utils";
import { AssetImg } from "../../../ui/AssetImg.tsx";
import { InlineRename } from "../../../ui/InlineRename.tsx";
import { DROPPING, EVENT_ROW, IMAGE_ROW, PAD, type LaneDrop } from "./lanes.ts";
import type { TimelineSession } from "./session.ts";
import {
  eventId,
  frameId,
  layerKeyId,
  pickedLayerSpan,
  pickedSpan,
  rowEnds,
  tickTimes,
  type Sheet,
  type Span,
} from "./timeline.ts";

const LANE = "relative border-b";

/**
 * The rows of events, frames, and layer keys. Only this follows a drag, and in it only the items
 * whose place changes. Presses are handled by the element around it, by each part's `data-item`,
 * `data-span-edge`, and `data-lane`.
 */
export function TimelineLanes({
  session,
  sheet: saved,
  picked: chosen,
  length: savedLength,
  perSecond,
  renaming,
  onRename,
  drop,
}: {
  session: TimelineSession;
  sheet: Sheet;
  picked: ReadonlySet<string>;
  length: number;
  perSecond: number;
  renaming: number | null;
  onRename: (i: number, name: string | null) => void;
  drop: LaneDrop;
}) {
  const draft = session.draft.useValue();
  const sheet = draft?.sheet ?? saved;
  const picked = draft?.picked ?? chosen;
  const length = draft?.length ?? savedLength;
  const x = (t: number) => PAD + t * perSecond;
  const ends = rowEnds(sheet.times, length);
  const frameSpan = pickedSpan(sheet, picked, length);
  // One tab stop: the arrows and J and K go between items.
  const stop = [...picked][0] ?? (sheet.frames.length ? frameId(0) : eventId(0));

  return (
    <>
      <div className={cn(LANE, EVENT_ROW)}>
        {sheet.events.map((event, i) =>
          renaming === i ? (
            <div
              key={i}
              className="absolute inset-y-0.5 z-10 w-28"
              style={{ left: x(event.time) }}
              onPointerDown={(e) => e.stopPropagation()}
            >
              <InlineRename
                value={event.name}
                aria-label="Event name"
                onCommit={(name) => onRename(i, name)}
                onCancel={() => onRename(i, null)}
              />
            </div>
          ) : (
            <Flag
              key={i}
              id={eventId(i)}
              name={event.name}
              time={event.time}
              left={x(event.time)}
              on={picked.has(eventId(i))}
              stop={stop === eventId(i)}
            />
          ),
        )}
      </div>
      <div className={cn(LANE, IMAGE_ROW, DROPPING)} {...drop("image")}>
        {!sheet.frames.length && (
          <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center whitespace-nowrap text-muted-fg">
            Drop images here to add frames.
          </span>
        )}
        {sheet.frames.map((src, i) => (
          <Clip
            key={i}
            id={frameId(i)}
            label={`Frame ${i + 1}, ${sheet.times[i]}s`}
            src={src}
            left={x(sheet.times[i]!)}
            width={(ends[i]! - sheet.times[i]!) * perSecond}
            on={picked.has(frameId(i))}
            stop={stop === frameId(i)}
          />
        ))}
        {frameSpan && <SpanHandles span={frameSpan} perSecond={perSecond} what="frames" />}
      </div>
      {sheet.layers.map((layer, n) => {
        const span = pickedLayerSpan(sheet, n, picked, length);
        const times = layer.keys.map((k) => k.time);
        const ends = rowEnds(times, length);
        return (
          <div key={n} className={cn(LANE, IMAGE_ROW, DROPPING)} {...drop(`layer:${n}`)}>
            {layer.keys.map((k, j) => (
              <Clip
                key={j}
                id={layerKeyId(n, j)}
                label={`${layer.name} ${k.image ? "image" : "empty"}, ${k.time}s`}
                src={k.image}
                left={x(k.time)}
                width={(ends[j]! - k.time) * perSecond}
                on={picked.has(layerKeyId(n, j))}
                stop={stop === layerKeyId(n, j)}
              />
            ))}
            {span && <SpanHandles span={span} perSecond={perSecond} what="keys" layer={n} />}
          </div>
        );
      })}
      {draft?.box && (
        <div
          className="pointer-events-none absolute z-10 border border-info bg-info/10"
          style={{
            left: draft.box.x,
            top: draft.box.y,
            width: draft.box.w,
            height: draft.box.h,
          }}
        />
      )}
      {draft?.at?.hit && (
        <div
          className="pointer-events-none absolute inset-y-0 z-10 w-px bg-info"
          style={{ left: x(draft.at.time) }}
        />
      )}
    </>
  );
}

/** A frame or a layer's key, as wide as it shows. One without a picture is a dashed gap. */
const Clip = memo(function Clip({
  id,
  label,
  src,
  left,
  width,
  on,
  stop,
}: {
  id: string;
  label: string;
  src: string;
  left: number;
  width: number;
  on: boolean;
  stop: boolean;
}) {
  return (
    <button
      type="button"
      data-item={id}
      tabIndex={stop ? 0 : -1}
      aria-label={label}
      aria-pressed={on}
      className={cn(
        "absolute inset-y-1 cursor-grab touch-none overflow-hidden rounded-sm border outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing",
        src ? "bg-muted" : "border-dashed bg-transparent",
        on ? "z-[1] border-info bg-info/20" : "border-fg/20 hover:border-fg/40",
      )}
      style={{ left, width: Math.max(6, width - 1) }}
    >
      {src && (
        <AssetImg
          src={src}
          alt=""
          draggable={false}
          className="pointer-events-none h-full max-w-none object-contain"
          style={{ imageRendering: "pixelated" }}
        />
      )}
    </button>
  );
});

const Flag = memo(function Flag({
  id,
  name,
  time,
  left,
  on,
  stop,
}: {
  id: string;
  name: string;
  time: number;
  left: number;
  on: boolean;
  stop: boolean;
}) {
  return (
    <button
      type="button"
      data-item={id}
      tabIndex={stop ? 0 : -1}
      aria-label={`${name} event, ${time}s`}
      aria-pressed={on}
      className={cn(
        "absolute inset-y-0.5 flex max-w-32 cursor-grab touch-none items-start border-l-2 outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing",
        on ? "z-[1] border-info" : "border-fg/60",
      )}
      style={{ left: left - 1 }}
    >
      <span
        className={cn(
          "truncate rounded-r-sm px-1 text-2xs leading-4",
          on ? "bg-info text-background" : "bg-muted text-fg",
        )}
      >
        {name}
      </span>
    </button>
  );
});

function SpanHandles({
  span,
  perSecond,
  what,
  layer,
}: {
  span: Span;
  perSecond: number;
  what: "frames" | "keys";
  layer?: number;
}) {
  return (["start", "end"] as const).map((side) => (
    <span
      key={side}
      role="separator"
      aria-label={`${side === "start" ? "Start" : "End"} of the selected ${what}`}
      data-span-edge={side}
      data-layer={layer}
      className={cn(
        "absolute inset-y-0 z-10 w-2 cursor-col-resize touch-none after:absolute after:inset-y-0.5 after:w-1 after:rounded-full after:bg-info pointer-coarse:w-5",
        // Inside the selection, so the items next to it can still be pressed.
        side === "start" ? "after:left-0" : "-translate-x-full after:right-0",
      )}
      style={{ left: PAD + span[side] * perSecond }}
    />
  ));
}

/** The ruler's marks, and the end of the animation. */
export function RulerMarks({
  session,
  length: savedLength,
  shownLength,
  perSecond,
}: {
  session: TimelineSession;
  length: number;
  shownLength: number;
  perSecond: number;
}) {
  const draft = session.draft.useValue();
  const length = draft?.length ?? savedLength;
  const x = (t: number) => PAD + t * perSecond;
  return (
    <>
      <div
        className="pointer-events-none absolute inset-y-0 bg-muted/60"
        style={{ left: x(length), right: 0 }}
      />
      <Ticks shownLength={shownLength} perSecond={perSecond} />
      <span
        role="separator"
        aria-label="End"
        data-end
        data-span-edge="end"
        className="absolute inset-y-0 z-10 w-3 -translate-x-1/2 cursor-col-resize touch-none after:absolute after:inset-y-0 after:left-1/2 after:w-0.5 after:-translate-x-1/2 after:bg-fg/50 hover:after:bg-info pointer-coarse:w-7"
        style={{ left: x(length) }}
      />
      {draft?.at && (
        <span
          className="pointer-events-none absolute top-0.5 z-20 rounded-sm bg-info px-1 text-2xs leading-4 text-background tabular-nums"
          style={{ left: x(draft.at.time) }}
        >
          {draft.at.time.toFixed(2)}
        </span>
      )}
    </>
  );
}

const Ticks = memo(function Ticks({
  shownLength,
  perSecond,
}: {
  shownLength: number;
  perSecond: number;
}) {
  return tickTimes(shownLength, perSecond).map(({ t, major }) => (
    <span
      key={t}
      className={cn(
        "pointer-events-none absolute bottom-0 border-l",
        major ? "h-full border-fg/25" : "h-1.5 border-fg/20",
      )}
      style={{ left: PAD + t * perSecond }}
    >
      {major && (
        <span className="absolute top-0.5 left-1 text-2xs leading-4 text-muted-fg tabular-nums">
          {t}s
        </span>
      )}
    </span>
  ));
});

/** The playhead, as a handle on the ruler or as the line down the lanes. */
export function Playhead({
  session,
  perSecond,
  length,
  handle,
}: {
  session: TimelineSession;
  perSecond: number;
  length: number;
  handle?: boolean;
}) {
  const time = session.clock.useValue();
  const style = { transform: `translateX(${PAD + time * perSecond}px)` };
  if (!handle)
    return (
      <div
        className="pointer-events-none absolute inset-y-0 left-0 z-10 w-px bg-destructive"
        style={style}
      />
    );
  return (
    <div
      role="slider"
      tabIndex={0}
      data-playhead
      aria-label="Playhead"
      aria-valuemin={0}
      aria-valuemax={length}
      aria-valuenow={Math.round(time * 1000) / 1000}
      aria-valuetext={`${time.toFixed(2)} seconds`}
      className="group absolute inset-y-0 left-0 z-20 -ml-1.5 flex w-3 touch-none items-end justify-center outline-none"
      style={style}
    >
      <svg
        viewBox="0 0 10 12"
        className="h-3 w-2.5 overflow-visible fill-destructive stroke-transparent group-focus-visible:stroke-ring group-focus-visible:stroke-2"
        aria-hidden
      >
        <path d="M1 0h8a1 1 0 0 1 1 1v6l-5 5-5-5V1a1 1 0 0 1 1-1z" />
      </svg>
    </div>
  );
}
