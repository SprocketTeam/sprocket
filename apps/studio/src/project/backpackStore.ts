import { useSyncExternalStore } from "react";
import type * as Blockly from "blockly/core";
import { emit } from "../listeners.ts";
import type { SceneNode, ScriptFile, StyleFile } from "./model.ts";

type BlockState = Blockly.serialization.blocks.State;

export type BackpackKind = "script" | "function" | "stack" | "value";

interface ItemBase {
  id: string;
  name: string;
  savedAt: number;
  folder?: string;
}

export interface BlockItem extends ItemBase {
  kind: BackpackKind;
  count: number;
  /** The first block's state has no coordinates; the rest are placed relative to it. */
  blocks: (BlockState & { dx?: number; dy?: number })[];
}

export interface BackpackImage {
  name: string;
  type: string;
  dataUrl: string;
}

export interface NodeItem extends ItemBase {
  kind: "node";
  node: SceneNode;
  /** Every image the node tree uses, by the asset id its props point at. */
  images: Record<string, BackpackImage>;
  /** Copies of the script files attached in the tree. */
  scripts?: ScriptFile[];
  /** Copies of the style files attached in the tree. */
  styles?: StyleFile[];
}

export type BackpackItem = BlockItem | NodeItem;

export const isNodeItem = (item: BackpackItem): item is NodeItem => item.kind === "node";
export const isBlockItem = (item: BackpackItem): item is BlockItem => item.kind !== "node";

const KEY = "sprocket:backpack";

const listeners = new Set<() => void>();
let items: BackpackItem[] | null = null;

function read(): BackpackItem[] {
  if (items) return items;
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    items = Array.isArray(parsed) ? (parsed as BackpackItem[]) : [];
  } catch {
    items = [];
  }
  return items;
}

/** False when the browser has no room left to keep the Backpack. */
export function commitBackpack(next: BackpackItem[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    return false;
  }
  items = next;
  emit(listeners);
  return true;
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

const EMPTY: BackpackItem[] = [];

export const getBackpack = read;

export function useBackpackItems() {
  return useSyncExternalStore(subscribe, read, () => EMPTY);
}

export const addToBackpack = (item: BackpackItem) => commitBackpack([item, ...read()]);

export const removeFromBackpack = (id: string) => commitBackpack(read().filter((i) => i.id !== id));

export const renameInBackpack = (id: string, name: string) =>
  commitBackpack(read().map((i) => (i.id === id ? { ...i, name } : i)));

const inFolder = (item: BackpackItem, folder?: string): BackpackItem => ({ ...item, folder });

/** No `folder` takes it out of the one it's in. */
export const moveInBackpack = (id: string, folder?: string) =>
  commitBackpack(read().map((i) => (i.id === id ? inFolder(i, folder) : i)));

/** Renames a folder, or without `to` removes it and keeps what's in it. */
export const renameBackpackFolder = (from: string, to?: string) =>
  commitBackpack(read().map((i) => (i.folder === from ? inFolder(i, to) : i)));

export function newFolderName(folders: readonly string[]) {
  let name = "New Folder";
  for (let n = 2; folders.includes(name); n++) name = `New Folder ${n}`;
  return name;
}

/** A folder is there while something is in it. */
export const foldersIn = (items: readonly BackpackItem[]) =>
  [...new Set(items.flatMap((i) => i.folder ?? []))].sort((a, b) => a.localeCompare(b));

export const BACKPACK_FULL = {
  title: "Backpack is full",
  detail: "The browser has no room left for it. Delete something from the Backpack and try again.",
} as const;

/** Only for tests: forget what was read so the next read comes from storage. */
export function resetBackpackCache() {
  items = null;
}
