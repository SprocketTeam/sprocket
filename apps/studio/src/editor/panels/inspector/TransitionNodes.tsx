import {
  RiArrowDownLine,
  RiArrowDownSLine,
  RiArrowLeftLine,
  RiArrowRightLine,
  RiArrowUpLine,
  type RemixiconComponentType,
} from "@remixicon/react";
import { EASES, easeAt, type Ease } from "@sprocket/lang";
import { Button } from "@sprocket/ui/chrome/button";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
} from "@sprocket/ui/chrome/combobox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@sprocket/ui/chrome/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@sprocket/ui/chrome/select";
import { Slider } from "@sprocket/ui/chrome/slider";
import { cn } from "@sprocket/ui/lib/utils";
import { useState } from "react";
import {
  findScene,
  locateNode,
  subscenesOf,
  type Scene,
  type TransitionDirection,
} from "../../../project/model.ts";
import {
  newRule,
  RULE_ACTIONS,
  ruleSpan,
  saveRule,
  transitionLength,
  type RuleAction,
  type TransitionRule,
} from "../../../project/transitionRules.ts";
import { NODE_DRAG_TYPE } from "../../../project/backpackNodes.ts";
import { store, useStudio } from "../../../project/store.ts";

const ARROWS: [TransitionDirection, RemixiconComponentType][] = [
  ["left", RiArrowLeftLine],
  ["up", RiArrowUpLine],
  ["down", RiArrowDownLine],
  ["right", RiArrowRightLine],
];

/** Advanced mode's timeline: each node of the two sides, its part, and when it plays. */
export function NodeList({
  names,
  where,
  rules,
  seconds,
  selected,
  onSelect,
  onChange,
}: {
  names: string[];
  where: (name: string) => string;
  rules: TransitionRule[];
  seconds: number;
  selected: string | null;
  onSelect: (name: string | null) => void;
  onChange: (rules: TransitionRule[]) => void;
}) {
  const ruled = new Map(rules.map((r) => [r.name, r]));
  const total = transitionLength(seconds, rules);
  return (
    <div className="overflow-hidden rounded-md border">
      <div className="grid grid-cols-[minmax(0,1fr)_7.5rem_minmax(0,1fr)] items-center gap-2 border-b bg-muted/40 px-2 py-1 text-[0.625rem] text-muted-fg">
        <span>Node</span>
        <span>Part</span>
        <span className="flex justify-between tabular-nums">
          <span>0 s</span>
          <span>{round(total)} s</span>
        </span>
      </div>
      {names.length === 0 && (
        <div className="px-2 py-3 text-center text-xs text-muted-fg">No nodes</div>
      )}
      <div className="scroll-fade max-h-56 overflow-auto">
        {names.map((name) => {
          const rule = ruled.get(name);
          const pick = () => onSelect(selected === name ? null : name);
          return (
            <div
              key={name}
              role="button"
              tabIndex={0}
              aria-pressed={selected === name}
              onClick={pick}
              onKeyDown={(e) => {
                if (e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return;
                e.preventDefault();
                pick();
              }}
              className={cn(
                "grid cursor-pointer grid-cols-[minmax(0,1fr)_7.5rem_minmax(0,1fr)] items-center gap-2 px-2 py-1 text-xs outline-none hover:bg-accent focus-visible:bg-accent",
                selected === name && "bg-accent",
              )}
            >
              <span className="flex min-w-0 items-center gap-1.5">
                <span className="truncate">{name}</span>
                <span className="shrink-0 text-[0.625rem] text-muted-fg">{where(name)}</span>
              </span>
              <span onClick={(e) => e.stopPropagation()}>
                <ActionSelect
                  value={rule?.action ?? "auto"}
                  onChange={(action) => {
                    onChange(
                      saveRule(
                        rules,
                        name,
                        action === "auto" ? null : { ...(rule ?? newRule(name)), action },
                      ),
                    );
                    onSelect(name);
                  }}
                />
              </span>
              <Span rule={rule} seconds={seconds} total={total} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

const round = (n: number) => Math.round(n * 100) / 100;

// Where a node's part sits in the whole transition; a node with no part of its own follows the kind.
function Span({
  rule,
  seconds,
  total,
}: {
  rule: TransitionRule | undefined;
  seconds: number;
  total: number;
}) {
  if (rule?.action === "stay")
    return <span className="text-[0.625rem] text-muted-fg">Stays put</span>;
  const { start, end } = rule ? ruleSpan(rule, seconds) : { start: 0, end: seconds };
  return (
    <span className="relative h-2 rounded-full bg-muted">
      <span
        className={cn("absolute inset-y-0 rounded-full", rule ? "bg-primary" : "bg-muted-fg/30")}
        style={{
          left: `${(start / total) * 100}%`,
          width: end > start ? `${((end - start) / total) * 100}%` : "2px",
        }}
      />
    </span>
  );
}

function ActionSelect({
  value,
  onChange,
  className,
}: {
  value: RuleAction | "auto";
  onChange: (action: RuleAction | "auto") => void;
  className?: string;
}) {
  const label = (v: RuleAction | "auto") =>
    v === "auto" ? "Auto" : (RULE_ACTIONS.find((a) => a.value === v)?.label ?? v);
  return (
    <Select value={value} onValueChange={(v) => v !== null && onChange(v)}>
      <SelectTrigger
        size="sm"
        className={cn("h-6 w-full cursor-pointer text-xs", className)}
        aria-label="Part"
      >
        <SelectValue>{(v: RuleAction | "auto") => label(v)}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="auto">Auto</SelectItem>
        {RULE_ACTIONS.map((a) => (
          <SelectItem key={a.value} value={a.value}>
            {a.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** One node's part in the transition, shown beside the preview when it's picked. */
export function NodeOptions({
  name,
  rule,
  seconds,
  others,
  onChange,
}: {
  name: string;
  rule: TransitionRule | undefined;
  seconds: number;
  others: string[];
  onChange: (rule: TransitionRule | null) => void;
}) {
  const [draft, setDraft] = useState<{ delay?: number; time?: number }>({});
  const delay = draft.delay ?? rule?.delay ?? 0;
  const time = draft.time ?? rule?.time ?? seconds;
  const slider = (key: "delay" | "time") => ({
    onValueChange: (v: number | readonly number[]) =>
      setDraft((d) => ({ ...d, [key]: Array.isArray(v) ? v[0]! : (v as number) })),
    onValueCommit: (v: number | readonly number[]) => {
      if (rule) onChange({ ...rule, [key]: Array.isArray(v) ? v[0]! : (v as number) });
      setDraft({});
    },
    onReset: () => {
      if (rule) onChange({ ...rule, [key]: key === "delay" ? 0 : null });
      setDraft({});
    },
  });
  const doc = rule
    ? RULE_ACTIONS.find((a) => a.value === rule.action)?.doc
    : "Follows the transition, like the rest of the scene.";
  const timed = rule && rule.action !== "stay";
  return (
    <div className="grid grid-cols-[5rem_minmax(0,1fr)] items-center gap-x-3 gap-y-3">
      <Label>Part</Label>
      <ActionSelect
        className="h-7"
        value={rule?.action ?? "auto"}
        onChange={(action) =>
          onChange(action === "auto" ? null : { ...(rule ?? newRule(name)), action })
        }
      />
      <p className="col-span-2 text-xs text-muted-fg">{doc}</p>
      {rule?.action === "morph" && (
        <>
          <Label>Into</Label>
          <NamePick
            names={others.filter((n) => n !== name)}
            value={rule.target}
            same={name}
            onChange={(target) => onChange({ ...rule, target })}
          />
        </>
      )}
      {rule?.action === "slide" && (
        <>
          <Label>Direction</Label>
          <div className="flex gap-1">
            {ARROWS.map(([dir, Arrow]) => (
              <Button
                key={dir}
                size="icon"
                variant={rule.toward === dir ? "secondary" : "ghost"}
                aria-pressed={rule.toward === dir}
                aria-label={dir}
                className="cursor-pointer"
                onClick={() => onChange({ ...rule, toward: dir })}
              >
                <Arrow />
              </Button>
            ))}
          </div>
        </>
      )}
      {timed && (
        <>
          <Label>Delay</Label>
          <div className="flex items-center gap-3">
            <Slider
              className="cursor-pointer"
              min={0}
              max={2}
              step={0.05}
              value={[delay]}
              {...slider("delay")}
            />
            <span className="w-12 shrink-0 text-right tabular-nums">{delay.toFixed(2)} s</span>
          </div>
        </>
      )}
      {timed && rule.action !== "cut" && (
        <>
          <Label>Time</Label>
          <div className="flex items-center gap-3">
            <Slider
              className="cursor-pointer"
              min={0.05}
              max={3}
              step={0.05}
              value={[time]}
              {...slider("time")}
            />
            <span
              className={cn(
                "w-12 shrink-0 text-right tabular-nums",
                rule.time === null && draft.time === undefined && "text-muted-fg",
              )}
            >
              {time.toFixed(2)} s
            </span>
          </div>
          <Label>Ease</Label>
          <div className="grid grid-cols-4 gap-1.5">
            {(["auto", ...EASES.map((e) => e.value)] as const).map((e) => (
              <EaseChip
                key={e}
                ease={e}
                on={rule.ease === e}
                onPick={() => onChange({ ...rule, ease: e })}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

const Label = ({ children }: { children: React.ReactNode }) => (
  <span className="text-muted-fg">{children}</span>
);

export function ScenePick({
  label,
  scenes,
  value,
  onChange,
}: {
  label: string;
  scenes: Scene[];
  value: Scene | undefined;
  onChange: (id: string) => void;
}) {
  const project = useStudio((s) => s.project);
  const parentOf = (s: Scene) => (s.parent ? findScene(project, s.parent) : undefined);
  const item = (scene: Scene, seen: Set<string>): React.ReactNode => {
    const subs = seen.has(scene.id)
      ? []
      : subscenesOf(project, scene.id).filter((sub) => sub.root && !seen.has(sub.id));
    if (!subs.length)
      return (
        <DropdownMenuRadioItem key={scene.id} value={scene.id}>
          {scene.name}
        </DropdownMenuRadioItem>
      );
    const inner = new Set([...seen, scene.id]);
    return (
      <DropdownMenuSub key={scene.id}>
        <DropdownMenuSubTrigger>{scene.name}</DropdownMenuSubTrigger>
        <DropdownMenuSubContent>
          <DropdownMenuRadioGroup
            value={value?.id ?? ""}
            onValueChange={(v) => onChange(String(v))}
          >
            {subs.map((sub) => item(sub, inner))}
          </DropdownMenuRadioGroup>
        </DropdownMenuSubContent>
      </DropdownMenuSub>
    );
  };
  const parent = value && parentOf(value);
  // A subscene picked from a submenu reads as its scene and itself; the node's own subscenes don't.
  const shown =
    value && parent && !scenes.includes(value) ? `${parent.name} > ${value.name}` : value?.name;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="outline"
            size="sm"
            className="h-7 min-w-0 flex-1 cursor-pointer justify-start gap-1.5 text-xs font-normal"
            aria-label={label}
          />
        }
      >
        <span className="text-muted-fg">{label}</span>
        <span className="min-w-0 flex-1 truncate text-left">{shown ?? "None"}</span>
        <RiArrowDownSLine className="text-muted-fg" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-(--anchor-width)">
        <DropdownMenuRadioGroup value={value?.id ?? ""} onValueChange={(v) => onChange(String(v))}>
          {scenes.map((s) => item(s, new Set()))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// Which node on the other side it morphs into; empty is the one with its own name.
function NamePick({
  names,
  value,
  same,
  onChange,
}: {
  names: string[];
  value: string;
  same: string;
  onChange: (name: string) => void;
}) {
  const items = ["", ...names];
  const labelOf = (n: string) => (n ? n : `Same name (${same})`);
  const [over, setOver] = useState(false);
  const droppedName = (e: React.DragEvent) => {
    const id = e.dataTransfer.getData(NODE_DRAG_TYPE);
    const name = id && locateNode(store.state.project, id)?.node.name;
    return name && names.includes(name) ? name : undefined;
  };
  return (
    <Combobox<string>
      items={items}
      value={value}
      itemToLabel={labelOf}
      onValueChange={(n) => n !== null && onChange(n)}
      autoHighlight
    >
      <ComboboxTrigger
        render={
          <Button
            variant="outline"
            className={cn("min-w-0 cursor-pointer justify-start", over && "ring-2 ring-primary")}
          />
        }
        chevron={false}
        // A node dragged from the Scene tree picks itself, when it's on the other side.
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes(NODE_DRAG_TYPE)) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = "copy";
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          setOver(false);
          const name = droppedName(e);
          if (!name) return;
          e.preventDefault();
          onChange(name);
        }}
      >
        <span className="min-w-0 flex-1 truncate text-left">{labelOf(value)}</span>
        <RiArrowDownSLine className="text-muted-fg" />
      </ComboboxTrigger>
      <ComboboxContent className="w-56">
        <ComboboxInput showTrigger={false} placeholder="Search nodes…" className="text-xs" />
        <ComboboxEmpty>No matches</ComboboxEmpty>
        <ComboboxList>
          {(n: string) => (
            <ComboboxItem key={n || "same"} value={n} className="text-xs">
              <span className="truncate">{labelOf(n)}</span>
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}

export function EaseChip({
  ease,
  on,
  onPick,
}: {
  ease: Ease | "auto";
  on: boolean;
  onPick: () => void;
}) {
  const at = (t: number) => (ease === "auto" ? 1 - (1 - t) ** 3 : easeAt(ease, t));
  const points = Array.from({ length: 33 }, (_, i) => {
    const t = i / 32;
    return `${(4 + t * 40).toFixed(1)},${(26 - at(t) * 18).toFixed(1)}`;
  }).join(" ");
  const label = ease === "auto" ? "auto" : (EASES.find((e) => e.value === ease)?.label ?? ease);
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onPick}
      className="option-card flex cursor-pointer flex-col items-center gap-0.5 rounded-md border px-1 py-1 transition-colors outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/30"
    >
      <svg viewBox="0 0 48 32" className="h-6 w-9 overflow-visible" aria-hidden>
        <polyline
          points={points}
          fill="none"
          className={on ? "stroke-primary" : "stroke-muted-fg"}
          strokeWidth={1.5}
          strokeLinejoin="round"
        />
      </svg>
      <span className="truncate text-[0.625rem] text-muted-fg">{label}</span>
    </button>
  );
}

/** Which node the options beside the preview are for; none is the whole transition. */
export function NodeTarget({
  names,
  where,
  value,
  onChange,
}: {
  names: string[];
  where: (name: string) => string;
  value: string | null;
  onChange: (name: string | null) => void;
}) {
  const items = ["", ...names];
  const labelOf = (n: string) => n || "(main transition)";
  return (
    <Combobox<string>
      items={items}
      value={value ?? ""}
      itemToLabel={labelOf}
      onValueChange={(n) => n !== null && onChange(n || null)}
      autoHighlight
    >
      <ComboboxTrigger
        render={
          <Button variant="outline" className="w-full min-w-0 cursor-pointer justify-start" />
        }
        chevron={false}
        aria-label="Node"
      >
        <span className="min-w-0 flex-1 truncate text-left">{labelOf(value ?? "")}</span>
        {value && <span className="shrink-0 text-[0.625rem] text-muted-fg">{where(value)}</span>}
        <RiArrowDownSLine className="text-muted-fg" />
      </ComboboxTrigger>
      <ComboboxContent className="w-60">
        <ComboboxInput showTrigger={false} placeholder="Search nodes…" className="text-xs" />
        <ComboboxEmpty>No matches</ComboboxEmpty>
        <ComboboxList>
          {(n: string) => (
            <ComboboxItem key={n || "whole"} value={n} className="gap-2 text-xs">
              <span className="min-w-0 flex-1 truncate">{labelOf(n)}</span>
              {n && <span className="text-[0.625rem] text-muted-fg">{where(n)}</span>}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
