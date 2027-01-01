import { RiDeleteBinLine } from "@remixicon/react";
import { Fragment, useSyncExternalStore } from "react";
import { Button } from "@sprocket/ui/chrome/button";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuLabel,
  ContextMenuRadioGroup,
  ContextMenuRadioItem,
  ContextMenuTrigger,
} from "@sprocket/ui/chrome/context-menu";
import { ToggleGroup, ToggleGroupItem } from "@sprocket/ui/chrome/toggle-group";
import { Input } from "@sprocket/ui/chrome/input";
import { ValueInput } from "@sprocket/ui/value-input";
import { assetRef } from "../../../project/assets.ts";
import {
  frameAt,
  frameTimes,
  imageAt,
  layersOf,
  lengthOf,
  overlaysOf,
  playhead,
  type ImageLayer,
} from "../../../project/keyframes.ts";
import type { Asset, SceneNode } from "../../../project/model.ts";
import { store } from "../../../project/store.ts";
import { defaultsOf } from "../../../project/style.ts";
import { setSetting, useSetting } from "../../../settings.ts";
import { useCheckerStyle } from "../sprite/checkerStyle.ts";
import { AssetImg } from "../../../ui/AssetImg.tsx";
import { NumberEdit } from "../../../ui/NumberEdit.tsx";
import { Hint } from "../../../ui/Hint.tsx";
import { ImageBrowser } from "../../../ui/ImageBrowser.tsx";
import type { TimelineSession } from "./session.ts";
import {
  frameId,
  moveItems,
  renameEvent,
  SPACINGS,
  type Sheet,
  type Spacing,
  pickedLayerSpan,
} from "./timeline.ts";

/** The preview, and what's picked, beside the timeline. */
export function TimelineSide({
  session,
  sprite,
  animation,
  sheet,
  ...editor
}: {
  session: TimelineSession;
  sprite: SceneNode;
  animation: SceneNode;
} & Omit<React.ComponentProps<typeof PickedEditor>, "session">) {
  const dragged = session.draft.useValue()?.sheet;
  return (
    <div className="flex h-32 shrink-0 gap-2 overflow-y-auto border-t p-2 @md:h-auto @md:w-40 @md:flex-col @md:border-t-0 @md:border-l @3xl:w-52">
      <SpritePreview session={session} sprite={sprite} animation={animation} sheet={dragged} />
      <div className="min-w-0 flex-1 @md:flex-none">
        <PickedEditor session={session} sheet={dragged ?? sheet} {...editor} />
      </div>
    </div>
  );
}

/** The sprite at the playhead, with its frame and layers, and the name of an event as it passes. */
function SpritePreview({
  session,
  sprite,
  animation,
  sheet,
}: {
  session: TimelineSession;
  sprite: SceneNode;
  animation: SceneNode;
  /** The timeline while something on it is dragged. */
  sheet?: Sheet;
}) {
  const flash = session.flash.useValue();
  const frames = Array.isArray(animation.props.frames) ? animation.props.frames : [];
  const times = sheet?.times ?? frameTimes(animation.props);
  const layers = sheet?.layers.map(byTime) ?? layersOf(animation.props);
  const over = sprite.children
    .filter((c) => c.type === "Animation" && overlaysOf(c).includes(animation.name))
    .map((c) => ({
      layers: layersOf(c.props),
      length: lengthOf(c.props),
      loop: c.props.loop !== false,
    }));
  // Only a different picture renders it again, not every move of the playhead.
  const images = useSyncExternalStore(session.clock.subscribe, () => {
    const time = session.clock.get();
    return [
      frames[frameAt(times, time)] || String(sprite.props.image ?? ""),
      ...layers.map((l) => imageAt(l, time)),
      ...over.flatMap((o) =>
        o.layers.map((l) => imageAt(l, playhead(time, o.length, o.loop).time)),
      ),
    ].join("\n");
  }).split("\n");
  const p = { ...defaultsOf("Sprite"), ...sprite.props, ...session.changes.useValue() };
  const full = Number(p.size) || 48;
  const flip = p.flipX ? -1 : 1;
  const pixelated = p.smoothing === false ? "pixelated" : undefined;
  const checker = useCheckerStyle(12);
  const background = useSetting("paint.checker");
  return (
    <ContextMenu>
      <ContextMenuTrigger
        className="relative block w-28 shrink-0 overflow-hidden rounded-md border @md:max-h-40 @md:min-h-20 @md:w-auto @md:flex-1"
        style={checker}
      >
        <div
          className="absolute top-1/2 left-1/2"
          style={{
            height: "80%",
            maxHeight: full,
            aspectRatio: 1,
            opacity: p.visible === false ? 0 : Number(p.opacity),
            transform: `translate(-50%, -50%) rotate(${Number(p.rotation)}deg) scale(${flip}, 1)`,
          }}
        >
          {images.filter(Boolean).map((image, i) => (
            <AssetImg
              key={`${i}/${image}`}
              src={image}
              alt={i ? "" : sprite.name}
              className="absolute inset-0 size-full object-contain"
              style={{ imageRendering: pixelated }}
            />
          ))}
        </div>
        {flash && (
          <span
            key={flash.n}
            className="pointer-events-none absolute top-1.5 left-1/2 -translate-x-1/2 animate-[sp-event-flash_0.9s_ease-out_forwards] rounded-sm bg-info px-1.5 text-2xs leading-4 text-background opacity-0"
          >
            {flash.name}
          </span>
        )}
      </ContextMenuTrigger>
      <ContextMenuContent className="min-w-44">
        <ContextMenuRadioGroup
          value={background}
          onValueChange={(value) => {
            if (value === "auto" || value === "light" || value === "dark")
              setSetting("paint.checker", value);
          }}
        >
          <ContextMenuLabel>Preview</ContextMenuLabel>
          <ContextMenuRadioItem value="auto">Auto</ContextMenuRadioItem>
          <ContextMenuRadioItem value="light">Light</ContextMenuRadioItem>
          <ContextMenuRadioItem value="dark">Dark</ContextMenuRadioItem>
        </ContextMenuRadioGroup>
      </ContextMenuContent>
    </ContextMenu>
  );
}

const byTime = (layer: ImageLayer): ImageLayer => ({
  ...layer,
  keys: [...layer.keys].sort((a, b) => a.time - b.time),
});

const NONE = "None";

/** Edits what's picked on the timeline: one item's time and value, or several at once. */
function PickedEditor({
  session,
  sheet,
  picked,
  images,
  spacing,
  onSpacing,
  onChange,
  onPicked,
  onDelete,
  onSpace,
}: {
  session: TimelineSession;
  sheet: Sheet;
  picked: ReadonlySet<string>;
  images: Asset[];
  spacing: Spacing;
  onSpacing: (spacing: Spacing) => void;
  onChange: (sheet: Sheet) => void;
  onPicked: (picked: ReadonlySet<string>) => void;
  onDelete: () => void;
  onSpace: () => void;
}) {
  if (!picked.size)
    return (
      <p className="text-muted-fg">
        Select a frame, key, or event to edit it.
        {/*You can also select multiple items to move them together or space them evenly.*/}
      </p>
    );
  const [id] = picked;
  const setTime = (time: number) => {
    const at = timeOf(sheet, id!);
    if (at === undefined) return;
    const r = moveItems(sheet, picked, Math.max(0, time) - at);
    onChange(r.sheet);
    onPicked(r.picked);
  };
  const title = (what: string) => (
    <div className="flex h-5 items-center text-muted-fg">
      <span className="min-w-0 flex-1 truncate">{what}</span>
      <Hint label="Delete (⌫)">
        <Button size="icon-xs" variant="ghost" aria-label="Delete" onClick={onDelete}>
          <RiDeleteBinLine />
        </Button>
      </Hint>
    </div>
  );
  if (picked.size > 1) {
    const frames = sheet.times.filter((_, i) => picked.has(frameId(i))).length;
    // The length only says where the last key ends, which doesn't matter here.
    const stretches =
      frames >= 2 || sheet.layers.some((_, n) => pickedLayerSpan(sheet, n, picked, 0));
    const what = frames === picked.size ? "frames" : "items";
    return (
      <div className="flex flex-col gap-1.5">
        {title(`${picked.size} ${what} selected`)}
        {stretches && (
          <>
            <span className="mt-1 text-muted-fg">Stretching</span>
            <ToggleGroup
              size="sm"
              variant="outline"
              value={[spacing]}
              onValueChange={(v) => v[0] && onSpacing(v[0] as Spacing)}
            >
              {SPACINGS.map((s) => (
                <Hint key={s.value} label={s.doc}>
                  <ToggleGroupItem value={s.value} className="h-6 flex-1 px-2 text-2xs">
                    {s.label}
                  </ToggleGroupItem>
                </Hint>
              ))}
            </ToggleGroup>
            {frames >= 2 && (
              <Button size="sm" variant="ghost" onClick={onSpace}>
                Space Evenly
              </Button>
            )}
          </>
        )}
      </div>
    );
  }
  const time = timeOf(sheet, id!) ?? 0;
  const timeEdit = (
    <NumberEdit
      lead="time"
      value={time}
      defaultValue={time}
      resettable={false}
      min={0}
      step={0.05}
      checkpoint={store.timelineCheckpoint.bind(store)}
      onChange={(v) => v !== null && setTime(v)}
    />
  );
  const [kind, a, b] = id!.split(":");
  const nameOf = (ref: string) =>
    ref ? (images.find((i) => assetRef(i.id) === ref)?.name ?? ref) : NONE;
  const refOf = (name: string) => {
    if (name === NONE) return "";
    const asset = images.find((i) => i.name === name);
    return asset ? assetRef(asset.id) : undefined;
  };

  if (kind === "frame") {
    const i = Number(a);
    return (
      <div className="flex flex-col gap-1.5">
        {title(`Frame ${i + 1}`)}
        {timeEdit}
        <div className="flex items-center gap-1">
          <ImageBrowser
            label="Image"
            value={sheet.frames[i] ?? ""}
            onChange={(ref) =>
              onChange({ ...sheet, frames: sheet.frames.map((f, j) => (j === i ? ref : f)) })
            }
            className="size-6"
          />
          <ValueInput
            aria-label="Image"
            value={nameOf(sheet.frames[i] ?? "")}
            options={images.map((im) => im.name)}
            onCommit={(name) => {
              const ref = refOf(name);
              if (ref)
                onChange({ ...sheet, frames: sheet.frames.map((f, j) => (j === i ? ref : f)) });
            }}
            inputClassName="font-sans"
          />
        </div>
      </div>
    );
  }
  if (kind === "layer") {
    const [n, j] = [Number(a), Number(b)];
    const layer = sheet.layers[n];
    const key = layer?.keys[j];
    if (!layer || !key) return null;
    const setImage = (image: string) => {
      const keys = layer.keys.map((k, m) => (m === j ? { ...k, image } : k));
      onChange({ ...sheet, layers: sheet.layers.map((l, m) => (m === n ? { ...l, keys } : l)) });
    };
    return (
      <div className="flex flex-col gap-1.5">
        {title(`Key on ${layer.name}`)}
        {timeEdit}
        <div className="flex items-center gap-1">
          <ImageBrowser
            label="Image"
            value={key.image}
            allowNone
            onChange={setImage}
            className="size-6"
          />
          <ValueInput
            aria-label="Image"
            value={nameOf(key.image)}
            options={[NONE, ...images.map((im) => im.name)]}
            onCommit={(name) => {
              const image = refOf(name);
              if (image !== undefined) setImage(image);
            }}
            inputClassName="font-sans"
          />
        </div>
      </div>
    );
  }
  const i = Number(a);
  const event = kind === "event" ? sheet.events[i] : undefined;
  if (!event) return null;
  return (
    <div className="flex flex-col gap-1.5">
      {title("Event")}
      <Input
        key={event.name}
        aria-label="Event name"
        className="h-6 px-1.5 text-xs"
        defaultValue={event.name}
        onBlur={(e) => {
          if (e.currentTarget.value.trim() !== event.name)
            onChange(renameEvent(sheet, i, e.currentTarget.value));
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          else if (e.key === "Escape") {
            e.currentTarget.value = event.name;
            e.currentTarget.blur();
          }
        }}
      />
      {timeEdit}
      <EventChanges session={session} />
    </div>
  );
}

/** What scripts have changed on the sprite by the playhead. */
function EventChanges({ session }: { session: TimelineSession }) {
  const changes = Object.entries(session.changes.useValue() ?? {});
  if (!changes.length) return null;
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 font-mono">
      {changes.map(([name, value]) => (
        <Fragment key={name}>
          <dt className="text-muted-fg">{name}</dt>
          <dd className="truncate text-right tabular-nums">
            {typeof value === "number" ? Math.round(value * 100) / 100 : String(value)}
          </dd>
        </Fragment>
      ))}
    </dl>
  );
}

function timeOf(sheet: Sheet, id: string): number | undefined {
  const [kind, a, b] = id.split(":");
  if (kind === "frame") return sheet.times[Number(a)];
  if (kind === "layer") return sheet.layers[Number(a)]?.keys[Number(b)]?.time;
  return sheet.events[Number(a)]?.time;
}
