import type { ComponentType } from "react";
import { formatBus, MASTER, parseBus } from "../../../project/buses.ts";
import { formatEvent } from "../../../project/keyframes.ts";
import { collisionLayers, DEFAULT_LAYER } from "../../../project/layers.ts";
import { newSound, parseSound } from "../../../project/sounds.ts";
import { store } from "../../../project/store.ts";
import { CollisionLayerEdit } from "./CollisionLayerEdit.tsx";
import { JsonItem } from "./jsonItems.tsx";
import { jsonItemName } from "./jsonValues.ts";
import {
  BusItem,
  EventItem,
  FrameItem,
  LayerItem,
  PointItem,
  SceneItem,
  SoundItem,
  TextItem,
  type ItemEditorProps,
} from "./itemEditors.tsx";

export interface ItemEditor {
  Editor: ComponentType<ItemEditorProps>;
  /** The value Add puts at the end; "" when it isn't given. */
  create?: (items: string[]) => string;
  /** Several rows per item, with Remove under them instead of beside. */
  block?: boolean;
  /** What a row shows while the list is being reordered, so tall items fold down to it. */
  name?: (value: string) => string;
  /** An item that stays put and can't be removed. */
  fixed?: (index: number, value: string) => boolean;
}

function nextBus(items: string[]) {
  const taken = new Set(items.map((i) => parseBus(i).name));
  let name = "Bus";
  for (let n = 2; taken.has(name); n++) name = `Bus${n}`;
  return formatBus({ name, volume: 100, mute: false, solo: false, output: MASTER });
}

function nextLayer(items: string[]) {
  if (!items.includes("Layer")) return "Layer";
  for (let n = 2; ; n++) if (!items.includes(`Layer${n}`)) return `Layer${n}`;
}

const nextScene = (items: string[]) =>
  store.state.project.scenes.find((s) => !items.includes(s.id))?.id ?? "";

const nextHit = (items: string[]) =>
  collisionLayers(store.state.project.settings).find((l) => !items.includes(l)) ?? DEFAULT_LAYER;

const textItem: ItemEditor = { Editor: TextItem };

// Keyed by `<NodeType>.<prop>` for one class, by a prop's name, or by `kind:<kind>`.
const editors: Record<string, ItemEditor> = {
  "collider.points": { Editor: PointItem, create: () => "0,0" },
  "collider.hits": { Editor: CollisionLayerEdit, create: nextHit },
  "Animation.frames": { Editor: FrameItem },
  "Animation.events": {
    Editor: EventItem,
    create: () => formatEvent({ name: "event", time: 0 }),
  },
  "kind:scenes": { Editor: SceneItem, create: nextScene },
  "kind:sounds": {
    Editor: SoundItem,
    create: newSound,
    block: true,
    name: (v) => parseSound(v).name,
  },
  "kind:json": { Editor: JsonItem, block: true, name: jsonItemName },
  "Project.layers": { Editor: LayerItem, create: nextLayer },
  "Project.collisionLayers": { Editor: LayerItem, create: nextLayer },
  "Project.buses": {
    Editor: BusItem,
    create: nextBus,
    block: true,
    name: (v) => parseBus(v).name,
    fixed: (index, v) => index === 0 && parseBus(v).name === MASTER,
  },
};

export function registerItemEditor(key: string, editor: ItemEditor) {
  editors[key] = editor;
}

export const itemEditorFor = (nodeType: string, prop: string, kind: string): ItemEditor =>
  editors[`${nodeType}.${prop}`] ?? editors[prop] ?? editors[`kind:${kind}`] ?? textItem;
