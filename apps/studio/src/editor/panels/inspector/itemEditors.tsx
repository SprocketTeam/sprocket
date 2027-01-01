import { RiArrowDownSLine } from "@remixicon/react";
import { cn } from "@sprocket/ui/lib/utils";
import { useState } from "react";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
} from "@sprocket/ui/chrome/combobox";
import { Checkbox } from "@sprocket/ui/chrome/checkbox";
import { Input } from "@sprocket/ui/chrome/input";
import { fieldBox, fieldFocus } from "@sprocket/ui/lib/field";
import { formatPoint, parsePoints } from "../../../project/collider.ts";
import { formatEvent, parseEvent } from "../../../project/keyframes.ts";
import { sceneKind } from "../../../project/model.ts";
import { projectSceneWord } from "../../../project/appProject.ts";
import { store, useStudio } from "../../../project/store.ts";
import { SceneIcon } from "../../scene/NodeIcon.tsx";
import { NumberEdit } from "../../../ui/NumberEdit.tsx";
import { ImagePropEdit } from "../../../ui/ImagePropEdit.tsx";
import { SoundPropEdit } from "../../../ui/SoundPropEdit.tsx";
import { Hint } from "../../../ui/Hint.tsx";
import { BusEffectFields } from "./BusEffectFields.tsx";
import { Field } from "./Field.tsx";
import { ValueInput } from "@sprocket/ui/value-input";
import { formatSound, parseSound, type SoundItem as Sound } from "../../../project/sounds.ts";
import {
  busNames,
  formatBus,
  MASTER,
  outputChoices,
  parseBus,
  projectBuses,
  type Bus,
} from "../../../project/buses.ts";

export interface ItemEditorProps {
  id: string;
  value: string;
  index: number;
  /** Every item in the list, this one included. */
  items: readonly string[];
  onChange: (value: string) => void;
}

export function TextItem({ id, value, onChange }: ItemEditorProps) {
  return (
    <Input
      id={id}
      className="w-full"
      value={value}
      aria-label="Item"
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

export function FrameItem({ id, value, onChange }: ItemEditorProps) {
  return <ImagePropEdit id={id} value={value} onChange={onChange} />;
}

export function EventItem({ id, value, onChange }: ItemEditorProps) {
  const event = parseEvent(value) ?? { name: "", time: 0 };
  return (
    <div className="grid w-full grid-cols-[1fr_5rem] gap-1">
      <Input
        id={id}
        className="w-full"
        value={event.name}
        aria-label="Event name"
        onChange={(e) => onChange(formatEvent({ ...event, name: e.target.value }))}
      />
      <NumberEdit
        aria-label="Seconds"
        value={event.time}
        defaultValue={0}
        min={0}
        step={0.1}
        checkpoint={store.timelineCheckpoint.bind(store)}
        onChange={(v) => onChange(formatEvent({ ...event, time: v ?? 0 }))}
      />
    </div>
  );
}

export function PointItem({ id, value, onChange }: ItemEditorProps) {
  const [x, y] = parsePoints([value])[0] ?? [0, 0];
  return (
    <div className="grid w-full grid-cols-2 gap-1">
      {(["x", "y"] as const).map((axis) => (
        <div key={axis} className="flex min-w-0 items-center gap-1">
          <span className="font-mono text-xs text-muted-fg">{axis}</span>
          <NumberEdit
            id={axis === "x" ? id : undefined}
            value={axis === "x" ? x : y}
            defaultValue={0}
            onChange={(v) => onChange(formatPoint(axis === "x" ? [v ?? 0, y] : [x, v ?? 0]))}
          />
        </div>
      ))}
    </div>
  );
}

export function SceneItem({ id, value, onChange }: ItemEditorProps) {
  const scenes = useStudio((s) => s.project.scenes);
  const scene = scenes.find((s) => s.id === value);
  const word = useStudio((s) => projectSceneWord(s.project));
  const nameOf = (key: string) => scenes.find((s) => s.id === key)?.name ?? `Missing ${word}`;
  return (
    <Combobox<string>
      items={scenes.map((s) => s.id)}
      value={scene ? value : null}
      itemToLabel={nameOf}
      onValueChange={(key) => key !== null && onChange(key)}
      autoHighlight
    >
      <ComboboxTrigger
        id={id}
        chevron={false}
        data-field-control=""
        className={cn(
          fieldBox,
          fieldFocus,
          "flex w-full min-w-0 cursor-default items-center gap-1.5 pl-2 text-left text-xs/relaxed outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30",
        )}
      >
        {scene && <SceneIcon type={sceneKind(scene)} className="size-3.5" />}
        <span className={cn("min-w-0 flex-1 truncate", !scene && "text-muted-fg")}>
          {scene ? scene.name : value ? `Missing ${word}` : "None"}
        </span>
        <span className="mr-0.5 flex size-6 shrink-0 items-center justify-center text-muted-fg">
          <RiArrowDownSLine className="size-3.5" />
        </span>
      </ComboboxTrigger>
      <ComboboxContent className="w-56">
        <ComboboxInput showTrigger={false} placeholder={`Search ${word}s…`} className="text-xs" />
        <ComboboxEmpty>No matches</ComboboxEmpty>
        <ComboboxList>
          {(key: string) => (
            <ComboboxItem key={key} value={key} className="gap-1.5 text-xs">
              <span className="truncate">{nameOf(key)}</span>
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}

// A name is kept on Enter or leaving the box, so renaming a layer moves its nodes once. A name
// that's already a layer merges this one into it.
export function LayerItem({ id, value, index, items, onChange }: ItemEditorProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? value;
  const name = text.trim();
  const merges = !!name && items.some((other, i) => i !== index && other.trim() === name);
  const commit = () => {
    if (draft !== null && name && name !== value) onChange(name);
    setDraft(null);
  };
  return (
    <div className="w-full">
      <Input
        id={id}
        className="w-full"
        value={text}
        aria-label="Layer"
        aria-invalid={draft !== null && !name}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          else if (e.key === "Escape" && draft !== null) {
            e.preventDefault();
            setDraft(null);
          }
        }}
      />
      {draft !== null && merges && (
        <p className="px-0.5 pt-0.5 text-2xs text-muted-fg">
          Merges into {name}: its nodes move there
        </p>
      )}
    </div>
  );
}

const SOUND_DEFAULTS = parseSound("{}");

// Scripts play a sound by its name, so a name is kept only when it's filled in and not taken.
export function SoundItem({ value, index, items, onChange }: ItemEditorProps) {
  const sound = parseSound(value);
  const [draft, setDraft] = useState<string | null>(null);
  const name = (draft ?? sound.name).trim();
  const problem = !name
    ? "Needs a name"
    : items.some((other, i) => i !== index && parseSound(other).name === name)
      ? `There's already a sound named ${name}`
      : undefined;
  const set = (change: Partial<Sound>) => onChange(formatSound({ ...sound, ...change }));
  const commit = () => {
    if (draft !== null && !problem && name !== sound.name) set({ name });
    setDraft(null);
  };
  const checkpoint = store.timelineCheckpoint.bind(store);
  const reset = (key: keyof Sound) => () => set({ [key]: SOUND_DEFAULTS[key] });
  const buses = busNames(useStudio((s) => s.project.settings));
  return (
    <div className="grid w-full min-w-0 gap-2">
      <Field label="name" doc="What scripts play it by." value={sound.name}>
        {(id) => (
          <Hint label={draft !== null ? problem : undefined}>
            <Input
              id={id}
              className="w-full font-mono"
              value={draft ?? sound.name}
              aria-invalid={draft !== null && !!problem}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={commit}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
                else if (e.key === "Escape" && draft !== null) {
                  e.preventDefault();
                  setDraft(null);
                }
              }}
            />
          </Hint>
        )}
      </Field>
      <Field label="sound" doc="The sound it plays." value={sound.sound} onReset={reset("sound")}>
        {(id) => <SoundPropEdit id={id} value={sound.sound} onChange={(v) => set({ sound: v })} />}
      </Field>
      <Field
        label="intro"
        doc="Played once first, then the sound with no gap."
        value={sound.intro}
        onReset={reset("intro")}
      >
        {(id) => <SoundPropEdit id={id} value={sound.intro} onChange={(v) => set({ intro: v })} />}
      </Field>
      <Field
        label="volume"
        doc="Percent: 100 is as recorded."
        scrub
        value={sound.volume}
        onReset={reset("volume")}
      >
        {(id, label) => (
          <NumberEdit
            id={id}
            label={label}
            value={sound.volume}
            defaultValue={SOUND_DEFAULTS.volume}
            min={0}
            max={200}
            checkpoint={checkpoint}
            onChange={(v) => set({ volume: v ?? SOUND_DEFAULTS.volume })}
          />
        )}
      </Field>
      <Field
        label="speed"
        doc="How fast it plays: 1 is as recorded."
        scrub
        value={sound.speed}
        onReset={reset("speed")}
      >
        {(id, label) => (
          <NumberEdit
            id={id}
            label={label}
            value={sound.speed}
            defaultValue={SOUND_DEFAULTS.speed}
            min={0.1}
            max={4}
            step={0.05}
            checkpoint={checkpoint}
            onChange={(v) => set({ speed: v ?? SOUND_DEFAULTS.speed })}
          />
        )}
      </Field>
      <Field
        label="bus"
        doc="The audio bus it plays through. A bus that's gone plays through Master."
        value={sound.bus}
        onReset={reset("bus")}
      >
        {(id) => (
          <ValueInput
            id={id}
            value={sound.bus}
            options={buses}
            inputClassName="font-sans"
            onCommit={(v) => set({ bus: v })}
          />
        )}
      </Field>
      {FLAGS.map(([flag, doc]) => (
        <Field key={flag} label={flag} doc={doc} value={sound[flag]} onReset={reset(flag)}>
          {(id) => (
            <Checkbox
              id={id}
              checked={sound[flag]}
              onCheckedChange={(c) => set({ [flag]: c === true })}
            />
          )}
        </Field>
      ))}
    </div>
  );
}

// Master keeps its name; any other name is kept when it's filled in and not taken.
export function BusItem({ value, index, items, onChange }: ItemEditorProps) {
  const bus = parseBus(value);
  const master = bus.name === MASTER && index === 0;
  const [draft, setDraft] = useState<string | null>(null);
  const name = (draft ?? bus.name).trim();
  const problem = !name
    ? "Needs a name"
    : items.some((other, i) => i !== index && parseBus(other).name === name)
      ? `There's already a bus named ${name}`
      : undefined;
  const set = (change: Partial<Bus>) => onChange(formatBus({ ...bus, ...change }));
  const commit = () => {
    if (draft !== null && !problem && name !== bus.name) set({ name });
    setDraft(null);
  };
  const buses = projectBuses({ buses: [...items] });
  const checkpoint = store.timelineCheckpoint.bind(store);
  return (
    <div className="grid w-full min-w-0 gap-2">
      <Field
        label="name"
        doc={
          master
            ? "Every bus ends up in Master; it keeps its name."
            : "What sounds and scripts pick it by."
        }
        value={bus.name}
      >
        {(id) => (
          <Hint label={draft !== null ? problem : undefined}>
            <Input
              id={id}
              className="w-full font-sans"
              value={draft ?? bus.name}
              readOnly={master}
              aria-invalid={draft !== null && !!problem}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={commit}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
                else if (e.key === "Escape" && draft !== null) {
                  e.preventDefault();
                  setDraft(null);
                }
              }}
            />
          </Hint>
        )}
      </Field>
      <Field
        label="volume"
        doc="Percent: 100 is as mixed, 0 is silent."
        scrub
        value={bus.volume}
        onReset={() => set({ volume: 100 })}
      >
        {(id, label) => (
          <NumberEdit
            id={id}
            label={label}
            value={bus.volume}
            defaultValue={100}
            min={0}
            max={200}
            checkpoint={checkpoint}
            onChange={(v) => set({ volume: v ?? 100 })}
          />
        )}
      </Field>
      {!master && (
        <Field
          label="output"
          doc="The bus it plays into. A bus can't play into one that plays into it."
          value={bus.output}
          onReset={() => set({ output: MASTER })}
        >
          {(id) => (
            <ValueInput
              id={id}
              value={bus.output}
              options={outputChoices(buses, bus.name)}
              inputClassName="font-sans"
              onCommit={(v) => set({ output: v })}
            />
          )}
        </Field>
      )}
      {BUS_FLAGS.filter(([flag]) => !master || flag !== "solo").map(([flag, doc]) => (
        <Field
          key={flag}
          label={flag}
          doc={doc}
          value={bus[flag]}
          onReset={() => set({ [flag]: false })}
        >
          {(id) => (
            <Checkbox
              id={id}
              checked={bus[flag]}
              onCheckedChange={(c) => set({ [flag]: c === true })}
            />
          )}
        </Field>
      ))}
      <BusEffectFields effects={bus} onChange={set} />
    </div>
  );
}

const BUS_FLAGS = [
  ["mute", "Silences it and every bus that plays into it."],
  ["solo", "While any bus is soloed, only soloed buses are heard."],
] as const;

const FLAGS = [
  ["loop", "Starts over when it ends."],
  ["autoplay", "Plays when the node appears."],
  ["sceneOnly", "Stops when the scene or subscene changes. Off, it plays on to its end."],
  ["overlap", "Playing it again while it plays starts another copy instead of starting over."],
] as const;
