import { useEffect, useRef, useState, type RefObject } from "react";
import {
  RiAddLine,
  RiArrowLeftLine,
  RiArrowRightLine,
  RiDeleteBinLine,
  RiDraggable,
  RiEditLine,
  RiMore2Line,
} from "@remixicon/react";
import { cn } from "@sprocket/ui/lib/utils";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@sprocket/ui/chrome/alert-dialog";
import { Button } from "@sprocket/ui/chrome/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@sprocket/ui/chrome/dropdown-menu";
import { Input } from "@sprocket/ui/chrome/input";
import { Popover, PopoverContent, PopoverTrigger } from "@sprocket/ui/chrome/popover";
import { Slider } from "@sprocket/ui/chrome/slider";
import { Toggle } from "@sprocket/ui/chrome/toggle";
import { ValueInput } from "@sprocket/ui/value-input";
import {
  busLevels,
  formatBus,
  MASTER,
  outputChoices,
  projectBuses,
  soundsOnBus,
  type Bus,
} from "../../project/buses.ts";
import { busEffects } from "../../project/busEffects.ts";
import { UNDO_BURST_MS } from "../../project/history.ts";
import { store, useStudio } from "../../project/store.ts";
import { Hint } from "../../ui/Hint.tsx";
import { InlineRename } from "../../ui/InlineRename.tsx";
import { busMeters, currentSession } from "../scene/runner.ts";
import { BusEffectFields } from "./inspector/BusEffectFields.tsx";
import { BusOrder, BusOrderHandle, BusOrderStrip } from "./mixer/busOrder.ts";
import { useKept } from "../../ui/useKept.ts";
import { typedNumber } from "../../ui/typedNumber.ts";

/** The top of the faders, in percent. */
const LOUDEST = 125;

const save = (buses: Bus[]) => store.setProjectSetting("buses", buses.map(formatBus));

/** The project's audio buses as strips, like Godot's Audio panel. */
export function MixerPanel() {
  const settings = useStudio((s) => s.project.settings);
  const running = useStudio((s) => s.running);
  const saved = projectBuses(settings);
  const root = useRef<HTMLDivElement>(null);
  // While running, the strips show what scripts set too.
  const buses = useLiveBuses(running, root) ?? saved;
  const heard = busLevels(buses);
  const [removing, setRemoving] = useState<{ bus: string; sounds: number } | null>(null);
  const shown = useKept(removing);
  const change = (i: number, fields: Partial<Bus>) =>
    save(saved.map((b, at) => (at === i ? { ...b, ...fields } : b)));
  const move = (i: number, by: number) => {
    const next = [...saved];
    const [moved] = next.splice(i, 1);
    next.splice(i + by, 0, moved!);
    save(next);
  };
  const reorder = (order: string[]) =>
    save(order.flatMap((name) => saved.find((b) => b.name === name) ?? []));
  const remove = (name: string) => save(saved.filter((b) => b.name !== name));
  const add = () => {
    const taken = new Set(buses.map((b) => b.name));
    let name = "Bus";
    for (let n = 2; taken.has(name); n++) name = `Bus${n}`;
    save([...saved, { name, volume: 100, mute: false, solo: false, output: MASTER }]);
  };
  const stripOf = (bus: Bus, i: number) => (
    <Strip
      key={bus.name}
      bus={bus}
      buses={buses}
      index={i}
      silent={heard.get(bus.name) === 0}
      running={running}
      onChange={(fields) => change(i, fields)}
      onMove={(by) => move(i, by)}
      onRemove={() => {
        const sounds = soundsOnBus(store.state.project).get(bus.name) ?? 0;
        if (sounds) setRemoving({ bus: bus.name, sounds });
        else remove(bus.name);
      }}
    />
  );
  return (
    <div ref={root} className="flex size-full min-h-0 flex-col text-xs">
      <BusOrder
        order={buses.map((b) => b.name)}
        onOrderChange={reorder}
        className="flex min-h-0 flex-1 gap-1.5 overflow-auto p-2"
      >
        {({ order }) => (
          <>
            {order
              .map((name) => buses.findIndex((b) => b.name === name))
              .filter((i) => i >= 0)
              .map((i) => stripOf(buses[i]!, i))}
            <Button
              variant="outline"
              size="sm"
              className="h-auto min-h-fit w-20 shrink-0 flex-col"
              onClick={add}
            >
              <RiAddLine /> Add Bus
            </Button>
          </>
        )}
      </BusOrder>
      <AlertDialog open={!!removing} onOpenChange={(open) => !open && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {shown?.bus}?</AlertDialogTitle>
            <AlertDialogDescription>
              {shown?.sounds === 1 ? "1 sound plays" : `${shown?.sounds} sounds play`} through it.
              They'll play through Master instead.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (removing) remove(removing.bus);
                setRemoving(null);
              }}
            >
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/**
 * While the game runs: its buses, with what scripts set, and the meters. The meters are drawn
 * straight on their elements each frame, so a game with the Mixer open renders nothing for them.
 */
function useLiveBuses(running: boolean, root: RefObject<HTMLDivElement | null>) {
  const [live, setLive] = useState<Bus[] | null>(null);
  useEffect(() => {
    if (!running) return;
    const levels = new Map<string, number>();
    const draw = (el: HTMLElement, level: number) => {
      el.style.clipPath = `inset(${100 - Math.round(Math.min(1, level) * 100)}% 0 0 0)`;
    };
    const meters = () => root.current?.querySelectorAll<HTMLElement>("[data-meter]") ?? [];
    let frame = requestAnimationFrame(function read() {
      frame = requestAnimationFrame(read);
      setLive(currentSession()?.buses() ?? null);
      if (!root.current?.clientWidth) return;
      const now = busMeters();
      for (const el of meters()) {
        const name = el.dataset.meter!;
        // Falls back slowly, like a real meter, so short sounds still show.
        const level = Math.max(now.get(name) ?? 0, (levels.get(name) ?? 0) * 0.9);
        levels.set(name, level);
        draw(el, el.dataset.silent === "true" ? 0 : level);
      }
    });
    return () => {
      cancelAnimationFrame(frame);
      setLive(null);
      for (const el of meters()) draw(el, 0);
    };
  }, [running, root]);
  return running ? live : null;
}

/**
 * A volume while its fader is dragged. It's saved once, when the drag ends. In a running game each
 * step is heard, so each is saved, and saving through a pause keeps them one step to undo.
 */
function useFader(volume: number, running: boolean, onSave: (volume: number) => void) {
  const [draft, setDraft] = useState<number | null>(null);
  const latest = useRef({ draft, onSave });
  useEffect(() => {
    latest.current = { draft, onSave };
  });
  const holding = draft !== null && running;
  useEffect(() => {
    if (!holding) return;
    const timer = setInterval(() => {
      const { draft, onSave } = latest.current;
      if (draft !== null) onSave(draft);
    }, UNDO_BURST_MS / 2);
    return () => clearInterval(timer);
  }, [holding]);
  return {
    volume: draft ?? volume,
    change: (next: number) => {
      setDraft(next);
      if (running) onSave(next);
    },
    commit: (next: number) => {
      setDraft(null);
      if (next !== volume) onSave(next);
    },
  };
}

function Strip({
  bus,
  buses,
  index,
  silent,
  running,
  onChange,
  onMove,
  onRemove,
}: {
  bus: Bus;
  buses: Bus[];
  index: number;
  /** Muted, or left out by another bus's solo. */
  silent: boolean;
  running: boolean;
  onChange: (fields: Partial<Bus>) => void;
  onMove: (by: number) => void;
  onRemove: () => void;
}) {
  const master = index === 0;
  const [renaming, setRenaming] = useState(false);
  const fader = useFader(bus.volume, running, (volume) => onChange({ volume }));
  const one = (v: number | readonly number[]) => Math.round(typeof v === "number" ? v : v[0]!);
  return (
    <BusOrderStrip
      value={bus.name}
      aria-label={bus.name}
      className="flex min-h-fit w-44 shrink-0 flex-col gap-1.5 rounded-md border bg-card p-1.5 data-moving:opacity-40"
    >
      <div className="flex items-center gap-0.5">
        {!master && (
          <Hint label="Drag to move">
            <BusOrderHandle
              value={bus.name}
              aria-label={`Move ${bus.name}`}
              className="-ml-1 flex h-6 w-4 shrink-0 cursor-grab items-center justify-center rounded-sm text-muted-fg outline-none hover:text-fg focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing [&_svg]:size-3.5"
            >
              <RiDraggable />
            </BusOrderHandle>
          </Hint>
        )}
        {master ? (
          <span className="flex h-6 min-w-0 flex-1 items-center truncate px-1.5 font-medium">
            {bus.name}
          </span>
        ) : (
          <BusName
            bus={bus}
            buses={buses}
            renaming={renaming}
            onRenaming={setRenaming}
            onRename={(name) => onChange({ name })}
          />
        )}
        {!master && (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<Button variant="ghost" size="icon-xs" aria-label={`More for ${bus.name}`} />}
            >
              <RiMore2Line />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => setRenaming(true)}>
                <RiEditLine /> Rename
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                disabledWhy={index <= 1 ? `${buses[0]!.name} stays first.` : undefined}
                onClick={() => onMove(-1)}
              >
                <RiArrowLeftLine /> Move Left
              </DropdownMenuItem>
              <DropdownMenuItem
                disabledWhy={index === buses.length - 1 ? "It's already last" : undefined}
                onClick={() => onMove(1)}
              >
                <RiArrowRightLine /> Move Right
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onClick={onRemove}>
                <RiDeleteBinLine /> Remove
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      <div className="flex min-h-0 flex-1 gap-2.5">
        <div
          className={cn("flex min-h-20 shrink-0 justify-center gap-2 px-1", silent && "opacity-50")}
        >
          <div className="relative flex">
            {/* Where 100% is on the fader. */}
            <span
              aria-hidden
              className="absolute -right-1 -left-1 h-px bg-fg/25"
              style={{ bottom: `calc(0.5rem + (100% - 1rem) * ${100 / LOUDEST})` }}
            />
            <Slider
              orientation="vertical"
              aria-label={`${bus.name} volume`}
              className="[&>div]:data-vertical:min-h-0"
              min={0}
              max={LOUDEST}
              value={Math.min(fader.volume, LOUDEST)}
              onReset={() => onChange({ volume: 100 })}
              onValueChange={(v) => fader.change(one(v))}
              onValueCommit={(v) => fader.commit(one(v))}
            />
          </div>
          <Meter bus={bus.name} silent={silent} />
        </div>
        <div className="flex min-w-0 flex-1 flex-col justify-end gap-1.5">
          <div className="flex items-center gap-1">
            <VolumeText
              bus={bus}
              shown={fader.volume}
              onCommit={(volume) => onChange({ volume })}
            />
            <Hint label="Mute">
              <Toggle
                size="sm"
                variant="outline"
                className="font-semibold aria-pressed:border-mute aria-pressed:bg-mute aria-pressed:text-mute-fg aria-pressed:hover:bg-mute/90"
                aria-label={`Mute ${bus.name}`}
                pressed={bus.mute}
                onPressedChange={(mute) => onChange({ mute })}
              >
                M
              </Toggle>
            </Hint>
            {!master && (
              <Hint label="Solo">
                <Toggle
                  size="sm"
                  variant="outline"
                  className={cn(
                    "font-semibold aria-pressed:border-solo",
                    // Mute wins over solo, so a muted, soloed bus shows S as an outline.
                    bus.mute
                      ? "aria-pressed:bg-solo/15 aria-pressed:text-solo"
                      : "aria-pressed:bg-solo aria-pressed:text-solo-fg aria-pressed:hover:bg-solo/90",
                  )}
                  aria-label={`Solo ${bus.name}`}
                  pressed={bus.solo}
                  onPressedChange={(solo) => onChange({ solo })}
                >
                  S
                </Toggle>
              </Hint>
            )}
          </div>
          <Effects bus={bus} onChange={onChange} />
          {master ? (
            <div className="flex h-6 items-center truncate px-1.5 text-muted-fg">Device Output</div>
          ) : (
            <Hint label="Output">
              <ValueInput
                value={bus.output}
                aria-label={`${bus.name} output`}
                options={outputChoices(buses, bus.name)}
                className="[&_[data-slot=input-group]]:h-6"
                inputClassName="px-1.5 font-sans"
                onCommit={(output) => onChange({ output })}
              />
            </Hint>
          )}
        </div>
      </div>
    </BusOrderStrip>
  );
}

function Effects({ bus, onChange }: { bus: Bus; onChange: (fields: Partial<Bus>) => void }) {
  const count = Object.keys(busEffects(bus)).length;
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            variant={count ? "secondary" : "outline"}
            size="sm"
            className="h-6 w-full"
            aria-label={`Effects of ${bus.name}`}
          />
        }
      >
        Effects{count > 0 && ` · ${count}`}
      </PopoverTrigger>
      <PopoverContent side="top" className="@container w-80 gap-2">
        <BusEffectFields effects={bus} onChange={onChange} />
      </PopoverContent>
    </Popover>
  );
}

function BusName({
  bus,
  buses,
  renaming,
  onRenaming,
  onRename,
}: {
  bus: Bus;
  buses: Bus[];
  renaming: boolean;
  onRenaming: (on: boolean) => void;
  onRename: (name: string) => void;
}) {
  if (!renaming)
    return (
      <span
        className="flex h-6 min-w-0 flex-1 items-center truncate px-1.5 font-medium"
        onDoubleClick={() => onRenaming(true)}
      >
        {bus.name}
      </span>
    );
  return (
    <div className="flex h-6 min-w-0 flex-1 items-center px-1.5 font-medium">
      <InlineRename
        value={bus.name}
        aria-label="Bus name"
        problem={(name) =>
          buses.some((b) => b !== bus && b.name === name)
            ? `There's already a bus named ${name}`
            : undefined
        }
        onCommit={(name) => {
          onRenaming(false);
          onRename(name);
        }}
        onCancel={() => onRenaming(false)}
      />
    </div>
  );
}

// The fader stops at 125%; louder than that is typed here.
function VolumeText({
  bus,
  shown,
  onCommit,
}: {
  bus: Bus;
  /** The volume, or where its fader is being dragged. */
  shown: number;
  onCommit: (volume: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  if (draft === null)
    return (
      <Hint label="Enter a volume">
        <button
          type="button"
          aria-label={`${bus.name} volume`}
          className="mr-auto h-6 rounded-sm px-1 text-muted-fg tabular-nums hover:bg-accent hover:text-fg"
          onClick={() => setDraft(String(bus.volume))}
        >
          {shown}%
        </button>
      </Hint>
    );
  const commit = () => {
    const n = typedNumber(draft);
    if (n !== undefined) onCommit(Math.round(Math.min(300, Math.max(0, n))));
    setDraft(null);
  };
  return (
    <Input
      autoFocus
      className="mr-auto h-6 w-12 px-1 text-center text-xs tabular-nums"
      aria-label={`${bus.name} volume`}
      inputMode="numeric"
      value={draft}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        else if (e.key === "Escape") {
          e.preventDefault();
          setDraft(null);
        }
      }}
    />
  );
}

function Meter({ bus, silent }: { bus: string; silent: boolean }) {
  return (
    <div aria-hidden className="relative w-1.5 overflow-hidden rounded-full bg-muted">
      {/* The full gradient, cut from the top, so loud sounds reach yellow and then red. */}
      <div
        data-meter={bus}
        data-silent={silent}
        className="absolute inset-0 bg-linear-to-t from-meter-low from-60% via-meter-mid via-80% to-meter-peak to-95% [clip-path:inset(100%_0_0_0)]"
      />
    </div>
  );
}
