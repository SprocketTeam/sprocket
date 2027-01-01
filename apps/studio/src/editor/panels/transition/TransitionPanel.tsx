import {
  RiPlayFill,
  RiStopFill,
  RiArrowDownLine,
  RiArrowDownSLine,
  RiArrowLeftLine,
  RiArrowLeftRightLine,
  RiArrowRightLine,
  RiArrowUpLine,
  type RemixiconComponentType,
} from "@remixicon/react";
import { EASES } from "@sprocket/lang";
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
import { Slider } from "@sprocket/ui/chrome/slider";
import { Switch } from "@sprocket/ui/chrome/switch";
import { Tabs, TabsList, TabsTrigger } from "@sprocket/ui/chrome/tabs";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { assetIdOf, findAsset, isImage, preloadAssets } from "../../../project/assets.ts";
import {
  allNodes,
  findScene,
  locateNode,
  PROJECT_SETTINGS,
  SCENE_SETTINGS,
  sceneKind,
  settingsOf,
  TRANSITION_OPTIONS,
  transitionOf,
  transitions,
  transitionUses,
  type Project,
  type PropValue,
  type Scene,
  type SceneNode,
  type TransitionDirection,
  type TransitionKind,
  type TransitionOrigin,
  updateNode,
  showsSubscenes,
} from "../../../project/model.ts";
import { subsceneIds } from "../../../project/instances.ts";
import { defaultsOf } from "../../../project/style.ts";
import {
  formatRule,
  rulesOf,
  saveRule,
  transitionLength,
} from "../../../project/transitionRules.ts";
import { projectSceneWord } from "../../../project/appProject.ts";
import { store, useStudio } from "../../../project/store.ts";
import { editState } from "../../../project/editState.ts";
import { BlockStack } from "../../../Loading.tsx";
import { ColorEdit } from "../../../ui/ColorEdit.tsx";
import { Hint, PointerHint } from "../../../ui/Hint.tsx";
import { NodeIcon, SceneIcon } from "../../scene/NodeIcon.tsx";
import { ScreenView } from "../../scene/screen/ScreenView.tsx";
import { previewTransition } from "../../scene/transition.ts";
import {
  EaseChip,
  NodeList,
  NodeOptions,
  NodeTarget,
  ScenePick,
} from "../inspector/TransitionNodes.tsx";
import { ruleNames, withSubscenes } from "../inspector/transitionScenes.ts";
import {
  ownerOf,
  sidesOf,
  transitionTarget,
  type TransitionOwner,
} from "../inspector/transitionSides.ts";
import { registerCloseGuard } from "../../shell/closeGuard.ts";
import { saveNow } from "../../projects/actions.ts";
import { TRANSITION_ICONS } from "./icons.ts";
import {
  applyAll,
  applyDraft,
  draftOf,
  draftTargets,
  hasDrafts,
  revertAll,
  revertDraft,
  setDraft,
  targetName,
  useDraftVersion,
} from "./transitionDraft.ts";

const TRANSITIONS_PANEL = "transitions";

const ARROWS: [TransitionDirection, RemixiconComponentType][] = [
  ["left", RiArrowLeftLine],
  ["up", RiArrowUpLine],
  ["down", RiArrowDownLine],
  ["right", RiArrowRightLine],
];

const ORIGINS: [TransitionOrigin, string][] = [
  ["center", "Center"],
  ["press", "Last Press"],
  ["node", "Pressed Node"],
  ["point", "Point"],
];

type Read = (name: string) => PropValue | undefined;
type SetValues = (values: Record<string, PropValue>) => void;

const round = (n: number) => Math.round(n * 100) / 100;

/** The Transitions tab: the selected scene's or Subscenes node's transition, with a live preview. */
export function TransitionPanel() {
  const target = useStudio(transitionTarget);
  const owner = ownerOf(target);
  const binding = useTransitionBinding(target, owner);
  const word = useStudio((s) => projectSceneWord(s.project));
  useEffect(() => {
    const guard = {
      get name() {
        const targets = draftTargets();
        return targets.length === 1
          ? `${targetName(targets[0]!)}'s scene transition`
          : "Transitions";
      },
      unsaved: hasDrafts,
      save: async () => {
        applyAll();
        await saveNow();
        return true;
      },
      discard: revertAll,
    };
    const off = registerCloseGuard(TRANSITIONS_PANEL, guard);
    const unsub = store.subscribe(() => void draftTargets());
    return () => {
      off();
      unsub();
    };
  }, []);
  if (!owner || !binding)
    return (
      <div className="flex size-full items-center justify-center p-4 text-center text-sm text-muted-fg">
        Select a {word} or Subscenes node
      </div>
    );
  return <TransitionEditor key={target} {...binding} owner={owner} />;
}

interface Binding {
  read: Read;
  set: SetValues;
  changed: boolean;
  apply: () => void;
  revert: () => void;
}

function useTransitionBinding(target: string, owner: TransitionOwner | null): Binding | null {
  const nodeId = owner && "node" in owner ? owner.node : null;
  const sceneId = owner && "scene" in owner ? owner.scene : null;
  const node = useStudio((s) => (nodeId ? locateNode(s.project, nodeId)?.node : undefined));
  const scene = useStudio((s) => (sceneId ? findScene(s.project, sceneId) : undefined));
  const running = useStudio((s) => s.running);
  const live = useStudio((s) => (nodeId ? editState(s).live?.[nodeId] : undefined));
  useDraftVersion();
  const drafted = draftOf(target);
  let stored: Record<string, PropValue | undefined>;
  if (node) stored = { ...defaultsOf(node.type), ...((running && live) || node.props) };
  else if (scene) stored = settingsOf(SCENE_SETTINGS[sceneKind(scene)], scene.settings);
  else return null;
  return {
    read: (name) => (drafted && name in drafted ? drafted[name] : stored[name]),
    set: (values) => setDraft(target, values),
    changed: !!drafted,
    apply: () => {
      applyDraft(target);
      void saveNow();
    },
    revert: () => revertDraft(target),
  };
}

function TransitionEditor({
  read,
  set,
  changed,
  apply,
  revert,
  owner,
}: Binding & { owner: TransitionOwner }) {
  const kind = String(read("transition") ?? "none") as TransitionKind;
  const project = useStudio((s) => s.project);
  const word = projectSceneWord(project);
  const sides = sidesOf(project, owner);
  const [fromId, setFromId] = useState<string | null>(null);
  const [toId, setToId] = useState<string | null>(null);
  const toPool = withSubscenes(project, sides.to);
  const fromPool = withSubscenes(project, sides.from);
  const to = toPool.find((s) => s.id === toId) ?? sides.to[sides.to.length > 1 ? 1 : 0];
  const from =
    fromPool.find((s) => s.id === fromId) ??
    sides.from.find((s) => s !== to) ??
    sides.from[0] ??
    to;
  const swappable = !!from && !!to && toPool.includes(from) && fromPool.includes(to);
  const advanced = read("transitionMode") === "advanced";
  const rules = rulesOf(read("transitionNodes"));
  const { names, where, others } = ruleNames(from, to, rules);
  const [picked, setPicked] = useState<string | null>(null);
  const node = advanced && picked && names.includes(picked) ? picked : null;
  // Each highlight counts, so moving back onto a kind plays it again.
  const [hover, setHover] = useState<{ kind: TransitionKind; count: number } | null>(null);
  const [draft, setDraft] = useState<Record<string, number>>({});
  const value = (name: string) => draft[name] ?? read(name);
  const shown = hover?.kind ?? kind;
  const info = transitions().find((t) => t.value === shown) ?? transitions()[0]!;
  const uses = transitionUses();
  const spec = transitionOf(
    Object.fromEntries([
      ["transition", shown],
      ...[...TRANSITION_OPTIONS].map((name) => [name, value(name)]),
    ]),
  );
  const slide = (name: string, fallback: number) => ({
    onValueChange: (v: number | readonly number[]) =>
      setDraft((d) => ({ ...d, [name]: Array.isArray(v) ? v[0]! : (v as number) })),
    onValueCommit: (v: number | readonly number[]) => {
      set({ [name]: Array.isArray(v) ? v[0]! : (v as number) });
      setDraft((d) => {
        const rest = { ...d };
        delete rest[name];
        return rest;
      });
    },
    onReset: () => set({ [name]: fallback }),
  });
  const num = (name: string, fallback: number) => {
    const n = Number(value(name) ?? fallback);
    return Number.isFinite(n) ? n : fallback;
  };
  const time = num("transitionTime", 0.5);
  const stagger = num("transitionStagger", 0.06);
  const ease = String(value("transitionEase") ?? "auto");
  const direction = String(value("transitionDirection") ?? "left");
  const order = String(value("transitionOrder") ?? "top-down");
  const color = String(value("transitionColor") || "#000000");
  const origin = String(value("transitionOrigin") ?? "center");
  const on = kind !== "none";
  const setRules = (next: typeof rules) => set({ transitionNodes: next.map(formatRule) });
  const whole = (
    <div className="p-2 grid grid-cols-[5rem_minmax(0,1fr)] items-center gap-x-3 gap-y-3">
      <Label>Time</Label>
      <SliderRow
        value={time}
        min={0.1}
        max={2}
        step={0.05}
        format={(v) => `${v.toFixed(2)} s`}
        {...slide("transitionTime", 0.5)}
      />
      <Label>Ease</Label>
      <div className="grid grid-cols-4 gap-1.5">
        {(["auto", ...EASES.map((e) => e.value)] as const).map((e) => (
          <EaseChip key={e} ease={e} on={ease === e} onPick={() => set({ transitionEase: e })} />
        ))}
      </div>
      {uses.direction.includes(kind) && (
        <>
          <Label>Direction</Label>
          <div className="flex gap-1">
            {ARROWS.map(([dir, Arrow]) => (
              <Button
                key={dir}
                size="icon"
                variant={direction === dir ? "secondary" : "ghost"}
                aria-pressed={direction === dir}
                aria-label={dir}
                className="cursor-pointer"
                onClick={() => set({ transitionDirection: dir })}
              >
                <Arrow />
              </Button>
            ))}
          </div>
        </>
      )}
      {uses.stagger.includes(kind) && (
        <>
          <Label>Stagger</Label>
          <SliderRow
            value={stagger}
            min={0}
            max={0.2}
            step={0.01}
            format={(v) => `${v.toFixed(2)} s`}
            {...slide("transitionStagger", 0.06)}
          />
        </>
      )}
      {uses.order.includes(kind) && (
        <>
          <Label>Order</Label>
          <Choices
            value={order}
            options={[
              ["top-down", "Top First"],
              ["bottom-up", "Bottom First"],
            ]}
            onPick={(o) => set({ transitionOrder: o })}
          />
        </>
      )}
      {uses.color.includes(kind) && (
        <>
          <Label>Color</Label>
          <ColorEdit
            id="transition-color"
            name="Color"
            value={color}
            defaultValue="#000000"
            onChange={(c) => set({ transitionColor: c })}
          />
        </>
      )}
      {uses.origin.includes(kind) && (
        <>
          <Label>Origin</Label>
          <Choices value={origin} options={ORIGINS} onPick={(o) => set({ transitionOrigin: o })} />
          {origin === "point" && (
            <>
              <Label>Across</Label>
              <SliderRow
                value={num("transitionOriginX", 50)}
                min={0}
                max={100}
                step={1}
                format={(v) => `${Math.round(v)}%`}
                {...slide("transitionOriginX", 50)}
              />
              <Label>Down</Label>
              <SliderRow
                value={num("transitionOriginY", 50)}
                min={0}
                max={100}
                step={1}
                format={(v) => `${Math.round(v)}%`}
                {...slide("transitionOriginY", 50)}
              />
            </>
          )}
        </>
      )}
      {uses.zoom.includes(kind) && (
        <>
          <Label>Zoom</Label>
          <SliderRow
            value={num("transitionZoom", 1.35)}
            min={0.5}
            max={3}
            step={0.05}
            format={(v) => `${v.toFixed(2)}×`}
            {...slide("transitionZoom", 1.35)}
          />
          <Label>Blur</Label>
          <SliderRow
            value={num("transitionBlur", 6)}
            min={0}
            max={20}
            step={1}
            format={(v) => `${Math.round(v)} px`}
            {...slide("transitionBlur", 6)}
          />
        </>
      )}
      {advanced && (
        <label className="col-span-2 flex cursor-pointer items-center justify-between gap-3">
          <span className="text-muted-fg">Text Line by Line</span>
          <Switch
            className="cursor-pointer"
            checked={read("transitionTextLines") === true}
            onCheckedChange={(checked) => set({ transitionTextLines: checked })}
          />
        </label>
      )}
    </div>
  );
  return (
    <div className="flex size-full min-h-0 flex-col text-sm @container-size">
      <OwnerHeader
        project={project}
        owner={owner}
        changed={changed}
        apply={apply}
        revert={revert}
      />
      <div className="flex shrink-0 items-center gap-1 border-b px-2 py-1.5">
        {sides.from.length > 0 && from && to ? (
          <>
            <ScenePick label="From" scenes={sides.from} value={from} onChange={setFromId} />
            <Hint label="Swap">
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label="Swap"
                disabledWhy={!swappable ? "These two can't swap" : undefined}
                className="cursor-pointer"
                onClick={() => {
                  setFromId(to.id);
                  setToId(from.id);
                }}
              >
                <RiArrowLeftRightLine />
              </Button>
            </Hint>
            <ScenePick label="To" scenes={sides.to} value={to} onChange={setToId} />
          </>
        ) : (
          <span className="flex-1 text-xs text-muted-fg">No other {word}s</span>
        )}
        <Tabs
          value={advanced ? "advanced" : "automatic"}
          onValueChange={(m) => set({ transitionMode: m as string })}
          className="ml-1 shrink-0"
        >
          <TabsList variant="segmented">
            <TabsTrigger
              value="automatic"
              disabledWhy={on ? undefined : "Pick a transition first."}
              className="cursor-pointer"
            >
              Automatic
            </TabsTrigger>
            <TabsTrigger
              value="advanced"
              disabledWhy={on ? undefined : "Pick a transition first."}
              className="cursor-pointer"
            >
              Advanced
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>
      <div className="flex shrink-0 items-center gap-3 border-b px-2 py-1.5">
        <KindPick
          kind={kind}
          onPick={(k) => set({ transition: k })}
          onHighlight={(k) =>
            setHover((h) =>
              k === null ? null : h?.kind === k ? h : { kind: k, count: (h?.count ?? 0) + 1 },
            )
          }
        />
        <p className="min-w-0 flex-1 text-xs text-muted-fg">{info.doc}</p>
      </div>
      <div className="scroll-fade min-h-0 flex-1 overflow-auto">
        <div className="flex flex-col gap-4 p-4">
          {/* Beside the preview: the node table in Advanced, else the settings; Advanced's
              settings, whose height changes with the node, go below everything. */}
          <div className="flex flex-col gap-4 @2xl:flex-row @2xl:items-start">
            <div className="flex shrink-0 justify-center">
              {from && to ? (
                <Preview
                  spec={spec}
                  pair={`${from.id}>${to.id}`}
                  {...framesOf(project, owner, from, to)}
                  replay={hover?.count ?? null}
                  pick={
                    on && advanced
                      ? { names, picked: node, onPick: (n) => setPicked(n === node ? null : n) }
                      : undefined
                  }
                />
              ) : (
                <div className="flex h-[min(45cqh,12rem)] w-[min(100cqw_-_2rem,40rem)] items-center justify-center rounded-lg text-muted-fg ring-1 ring-fg/10 @2xl:w-[min(50cqw,40rem)]">
                  No {word}s to preview
                </div>
              )}
            </div>
            {on && (
              <div className="flex min-w-0 flex-1 flex-col gap-4">
                {advanced ? (
                  <NodeList
                    names={names}
                    where={where}
                    rules={rules}
                    seconds={time}
                    selected={node}
                    onSelect={setPicked}
                    onChange={setRules}
                  />
                ) : (
                  whole
                )}
              </div>
            )}
          </div>
          {on && advanced && (
            <div className="flex flex-col gap-4">
              <NodeTarget names={names} where={where} value={node} onChange={setPicked} />
              {node ? (
                <NodeOptions
                  key={node}
                  name={node}
                  rule={rules.find((r) => r.name === node)}
                  seconds={time}
                  others={others(node)}
                  onChange={(rule) => setRules(saveRule(rules, node, rule))}
                />
              ) : (
                whole
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// A scene's place in the project, like "Scenes/Level 1".
function scenePath(project: Project, scene: Scene): string {
  const parts = [scene.name];
  const seen = new Set<string>();
  for (
    let at = scene.folder;
    at && !seen.has(at);
    at = project.folders?.find((f) => f.id === at)?.parent
  ) {
    seen.add(at);
    const folder = project.folders?.find((f) => f.id === at);
    const holder = folder ? undefined : findScene(project, at);
    const name = folder?.name ?? holder?.name;
    if (!name) break;
    parts.unshift(name);
    if (holder) break;
  }
  return parts.join("/");
}

// Whose transition this is, and where; Revert and Save on the right.
function OwnerHeader({
  project,
  owner,
  changed,
  apply,
  revert,
}: {
  project: Project;
  owner: TransitionOwner;
  changed: boolean;
  apply: () => void;
  revert: () => void;
}) {
  const located = "node" in owner ? locateNode(project, owner.node) : undefined;
  const scene = "scene" in owner ? findScene(project, owner.scene) : undefined;
  const path = scene ? scenePath(project, scene) : "";
  const folders = path.slice(0, path.lastIndexOf("/") + 1).replace(/\/$/, "");
  return (
    <div className="flex h-9 shrink-0 items-center gap-1.5 border-b px-3">
      {located ? (
        <>
          <NodeIcon type={located.node.type} />
          <span className="truncate font-medium">{located.node.name}</span>
          <span className="shrink-0 text-xs text-muted-fg">in {located.scene.name}</span>
        </>
      ) : (
        scene && (
          <>
            <SceneIcon type={sceneKind(scene)} />
            <PointerHint label={path}>
              <span className="min-w-0 truncate">
                {folders && <span className="text-muted-fg">{folders}/</span>}
                <span className="font-medium">{scene.name}</span>
              </span>
            </PointerHint>
          </>
        )
      )}
      <div className="ml-auto flex shrink-0 items-center gap-1 pl-3">
        <Button
          size="sm"
          variant="ghost"
          disabledWhy={!changed ? "Nothing changed" : undefined}
          onClick={revert}
        >
          Revert
        </Button>
        <Button size="sm" disabledWhy={!changed ? "Nothing changed" : undefined} onClick={apply}>
          Save
        </Button>
      </div>
    </div>
  );
}

// The kind, searchable; highlighting one plays it in the preview.
function KindPick({
  kind,
  onPick,
  onHighlight,
}: {
  kind: TransitionKind;
  onPick: (kind: TransitionKind) => void;
  onHighlight: (kind: TransitionKind | null) => void;
}) {
  const all = transitions();
  const labelOf = (k: TransitionKind) => all.find((t) => t.value === k)?.label ?? k;
  const Current = TRANSITION_ICONS[kind];
  return (
    <Combobox<TransitionKind>
      items={all.map((t) => t.value)}
      value={kind}
      itemToLabel={labelOf}
      onValueChange={(k) => k !== null && onPick(k)}
      onHighlight={(k, details) => {
        // Opening highlights the current kind on its own; that isn't the user moving to it.
        if (details.event) onHighlight(k);
      }}
      onOpenChange={(open) => !open && onHighlight(null)}
      autoHighlight
    >
      <ComboboxTrigger
        render={<Button variant="outline" className="w-40 shrink-0 cursor-pointer justify-start" />}
        chevron={false}
        aria-label="Transition"
      >
        <Current className="text-muted-fg" />
        <span className="min-w-0 flex-1 truncate text-left">{labelOf(kind)}</span>
        <RiArrowDownSLine className="text-muted-fg" />
      </ComboboxTrigger>
      <ComboboxContent className="w-48">
        <ComboboxInput showTrigger={false} placeholder="Search transitions…" className="text-xs" />
        <ComboboxEmpty>No matches</ComboboxEmpty>
        <ComboboxList>
          {(k: TransitionKind) => {
            const Icon = TRANSITION_ICONS[k];
            return (
              <ComboboxItem key={k} value={k} className="gap-2 text-xs">
                <Icon className="size-4 shrink-0 text-muted-fg" />
                <span className="truncate">{labelOf(k)}</span>
              </ComboboxItem>
            );
          }}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}

const Label = ({ children }: { children: React.ReactNode }) => (
  <span className="text-muted-fg">{children}</span>
);

function Choices<T extends string>({
  value,
  options,
  onPick,
}: {
  value: string;
  options: readonly (readonly [T, string])[];
  onPick: (value: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1">
      {options.map(([v, label]) => (
        <Button
          key={v}
          variant={value === v ? "secondary" : "ghost"}
          aria-pressed={value === v}
          className="cursor-pointer"
          onClick={() => onPick(v)}
        >
          {label}
        </Button>
      ))}
    </div>
  );
}

function SliderRow({
  value,
  format,
  ...props
}: {
  value: number;
  min: number;
  max: number;
  step: number;
  format: (value: number) => string;
  onValueChange: (v: number | readonly number[]) => void;
  onValueCommit: (v: number | readonly number[]) => void;
  onReset: () => void;
}) {
  return (
    <div className="flex items-center gap-3">
      <Slider className="cursor-pointer" value={[value]} {...props} />
      <span className="w-12 shrink-0 text-right tabular-nums">{format(value)}</span>
    </div>
  );
}

// A subscene is seen inside its scene: the scene, with its Subscenes node showing that subscene.
function showing(project: Project, sub: Scene, holder?: SceneNode): Scene {
  const parent = sub.parent ? findScene(project, sub.parent) : undefined;
  const root = parent?.root;
  const node =
    holder ?? (root && allNodes(root).find((n) => showsSubscenes(n.type) && !n.children.length));
  if (!parent || !root || !node) return sub;
  const index = Math.max(0, subsceneIds(project, node).indexOf(sub.id));
  return {
    ...parent,
    root: updateNode(root, node.id, (n) => ({ ...n, props: { ...n.props, start: index + 1 } })),
  };
}

// As in the game: a Subscenes node's change stays inside the node and runs backward to an earlier
// subscene; a scene's covers the whole screen.
function framesOf(project: Project, owner: TransitionOwner, from: Scene, to: Scene) {
  const located = "node" in owner ? locateNode(project, owner.node) : undefined;
  if (!located || located.node.children.length)
    return {
      frames: [showing(project, from), showing(project, to)] as const,
      within: "",
      direction: 1 as const,
    };
  const { node } = located;
  const ids = subsceneIds(project, node);
  const at = (s: Scene) => ids.indexOf(s.id);
  return {
    frames: [showing(project, from, node), showing(project, to, node)] as const,
    within: node.id,
    direction: (at(to) < at(from) ? -1 : 1) as 1 | -1,
  };
}

// Every picture the two scenes show, scenes placed inside them included, split into stored and web.
function picturesIn(project: Project, scenes: Scene[]) {
  const stored = new Set<string>();
  const web = new Set<string>();
  const seen = new Set<string>();
  const add = (v: unknown) => {
    if (Array.isArray(v)) return v.forEach(add);
    if (typeof v !== "string" || !v) return;
    const id = assetIdOf(v);
    const asset = id ? findAsset(project, id) : undefined;
    if (id && asset && isImage(asset)) stored.add(id);
    else if (/^(data:image\/|https?:)/.test(v)) web.add(v);
  };
  const walk = (scene: Scene | undefined) => {
    if (!scene || seen.has(scene.id)) return;
    seen.add(scene.id);
    for (const n of allNodes(scene.root)) {
      Object.values(n.props).forEach(add);
      if (n.instance) walk(findScene(project, n.instance));
    }
  };
  scenes.forEach(walk);
  return JSON.stringify([[...stored].sort(), [...web].sort()]);
}

// True once every picture is loaded and decoded, so the preview never draws half a scene.
function usePicturesReady(key: string) {
  const workspace = useStudio((s) => s.workspace);
  const [ready, setReady] = useState<string | null>(null);
  useEffect(() => {
    const [stored, web] = JSON.parse(key) as [string[], string[]];
    let live = true;
    const loads = preloadAssets(workspace, stored);
    const decodes = web.map((src) => {
      const img = new Image();
      img.src = src;
      return img.decode().catch(() => {});
    });
    void Promise.all([loads.done, ...decodes]).then(() => live && setReady(key));
    return () => {
      live = false;
      loads.release();
    };
  }, [workspace, key]);
  return ready === key;
}

// The project's own two scenes, drawn by the game's renderer: the first, then the change into the
// second, over and over; any change starts it again from the first. While a kind is hovered (each
// hover a new `replay`), it plays once instead.
function Preview({
  spec,
  pair,
  frames,
  within,
  direction,
  replay,
  pick,
}: {
  spec: ReturnType<typeof transitionOf>;
  pair: string;
  frames: readonly [Scene, Scene];
  within: string;
  direction: 1 | -1;
  replay: number | null;
  pick?: Pick;
}) {
  const project = useStudio((s) => s.project);
  const ready = usePicturesReady(picturesIn(project, [...frames]));
  const screen = settingsOf(PROJECT_SETTINGS, project.settings);
  const stage = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const length = spec ? transitionLength(spec.seconds, spec.rules) : 0;
  const [playing, setPlaying] = useState(true);
  const key = JSON.stringify([spec, pair, within, direction, ready, replay, playing]);
  // Which run has changed to the second scene; a new key is back on the first without an update.
  const [played, setPlayed] = useState<string | null>(null);
  const side = played === key ? 1 : 0;
  const start = useEffectEvent(() => {
    const once = replay !== null;
    if (!ready || (!playing && !once)) return;
    let stop = () => {};
    let progress: Animation | undefined;
    let frame = 0;
    let timer = 0;
    const clear = () => {
      stop();
      stop = () => {};
      progress?.cancel();
      cancelAnimationFrame(frame);
    };
    const play = () => {
      const el = stage.current;
      const into = layer.current;
      if (!el || !into) return;
      clear();
      if (spec) stop = previewTransition({ ...spec, within, direction }, el, into);
      // The transition's animations start on the next frame; so does its progress.
      frame = requestAnimationFrame(() => {
        progress = bar.current?.animate(
          { transform: ["scaleX(0)", "scaleX(1)"] },
          { duration: Math.max(1, length * 1000), fill: "forwards" },
        );
      });
      flushSync(() => setPlayed(key));
      if (!once) timer = window.setTimeout(again, length * 1000 + 1200);
    };
    const again = () => {
      clear();
      setPlayed(null);
      timer = window.setTimeout(play, 600);
    };
    timer = window.setTimeout(play, once ? 150 : 450);
    return () => {
      clearTimeout(timer);
      clear();
    };
  });
  // The key covers every input, so a new one restarts the run.
  useEffect(() => start(), [key]);
  const w = Number(screen.width) || 4;
  const h = Number(screen.height) || 3;
  return (
    <div
      className="flex w-(--preview-w) flex-col gap-2 @2xl:w-(--preview-side-w)"
      // As wide as fits (half the panel beside the table or settings), never so tall that the
      // settings run out of room.
      style={
        {
          "--preview-w": `min(100cqw - 2rem, 640px, calc(45cqh * ${w / h}))`,
          "--preview-side-w": `min(50cqw, 640px, calc(45cqh * ${w / h}))`,
        } as React.CSSProperties
      }
    >
      <div className="relative overflow-hidden rounded-lg ring-1 ring-fg/10">
        <div
          ref={stage}
          className="relative w-full overflow-hidden bg-black select-none"
          style={{ aspectRatio: `${w} / ${h}` }}
          inert
        >
          {ready ? (
            <ScreenView key={side} scene={frames[side]} screen={{ report: false }} />
          ) : (
            <div
              role="status"
              aria-label="Loading"
              className="absolute inset-0 flex items-center justify-center bg-background"
            >
              <BlockStack className="h-12" />
            </div>
          )}
        </div>
        <div ref={layer} className="pointer-events-none absolute inset-0" inert />
        {pick && <PickLayer stage={stage} {...pick} />}
      </div>
      <div className="flex items-center gap-2 text-xs text-muted-fg tabular-nums">
        <Hint label={playing ? "Stop" : "Play"}>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={playing ? "Stop" : "Play"}
            aria-pressed={playing}
            className="cursor-pointer"
            onClick={() => setPlaying((p) => !p)}
          >
            {playing ? <RiStopFill /> : <RiPlayFill />}
          </Button>
        </Hint>
        <span aria-hidden>0 s</span>
        <div className="relative h-1 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden>
          <div
            ref={bar}
            className="absolute inset-0 origin-left bg-primary"
            style={{ transform: "scaleX(0)" }}
          />
        </div>
        <span aria-hidden>{round(length)} s</span>
      </div>
    </div>
  );
}

interface Pick {
  names: string[];
  picked: string | null;
  onPick: (name: string | null) => void;
}

const visible = (el: HTMLElement) => !el.checkVisibility || el.checkVisibility();

// The topmost listed node under a point: later in the page draws over earlier.
function nameAt(stage: HTMLElement, names: Set<string>, x: number, y: number) {
  let hit: string | null = null;
  for (const el of stage.querySelectorAll<HTMLElement>("[data-name]")) {
    if (!names.has(el.dataset.name!) || !visible(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.width && r.height && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom)
      hit = el.dataset.name!;
  }
  return hit;
}

// Advanced mode picks a node by clicking it in the preview; the picked and hovered ones are outlined.
function PickLayer({
  stage,
  names,
  picked,
  onPick,
}: Pick & { stage: React.RefObject<HTMLDivElement | null> }) {
  const [over, setOver] = useState<string | null>(null);
  const pickedBox = useRef<HTMLDivElement>(null);
  const overBox = useRef<HTMLDivElement>(null);
  const listed = new Set(names);
  // The nodes move while it plays, so the outlines follow them every frame.
  useEffect(() => {
    let frame = 0;
    const place = (box: HTMLDivElement | null, name: string | null) => {
      const el = stage.current;
      if (!box) return;
      const rects =
        el && name
          ? [...el.querySelectorAll<HTMLElement>(`[data-name="${CSS.escape(name)}"]`)]
              .filter(visible)
              .map((n) => n.getBoundingClientRect())
              .filter((r) => r.width && r.height)
          : [];
      if (!el || !rects.length) {
        box.style.display = "none";
        return;
      }
      const at = el.getBoundingClientRect();
      const left = Math.min(...rects.map((r) => r.left)) - at.left;
      const top = Math.min(...rects.map((r) => r.top)) - at.top;
      box.style.display = "";
      box.style.left = `${left}px`;
      box.style.top = `${top}px`;
      box.style.width = `${Math.max(...rects.map((r) => r.right)) - at.left - left}px`;
      box.style.height = `${Math.max(...rects.map((r) => r.bottom)) - at.top - top}px`;
    };
    const tick = () => {
      place(pickedBox.current, picked);
      place(overBox.current, over === picked ? null : over);
      frame = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, [stage, picked, over]);
  const hit = (e: { clientX: number; clientY: number }) =>
    stage.current ? nameAt(stage.current, listed, e.clientX, e.clientY) : null;
  return (
    <div
      className="absolute inset-0"
      style={{ cursor: over ? "pointer" : "default" }}
      onPointerMove={(e) => setOver(hit(e))}
      onPointerLeave={() => setOver(null)}
      onClick={(e) => onPick(hit(e))}
    >
      <div
        ref={overBox}
        className="pointer-events-none absolute rounded-xs ring-1 ring-primary/60"
        style={{ display: "none" }}
      />
      <div
        ref={pickedBox}
        className="pointer-events-none absolute rounded-xs ring-2 ring-primary"
        style={{ display: "none" }}
      />
    </div>
  );
}
