import { useSyncExternalStore } from "react";
import {
  findScene,
  locateNode,
  SCENE_SETTINGS,
  sceneKind,
  settingsOf,
  type PropValue,
} from "../../../project/model.ts";
import { defaultsOf } from "../../../project/style.ts";
import { store } from "../../../project/store.ts";
import { setLiveProp } from "../../scene/runner.ts";
import { ownerOf } from "../inspector/transitionSides.ts";
import { guardsChanged } from "../../shell/closeGuard.ts";

type Values = Record<string, PropValue>;

const drafts = new Map<string, Values>();
const listeners = new Set<() => void>();
let version = 0;

const changed = () => {
  version++;
  listeners.forEach((l) => l());
  guardsChanged();
};

export function useDraftVersion() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => version,
  );
}

function storedValues(target: string): Values | null {
  const { project } = store.state;
  const owner = ownerOf(target);
  if (owner && "node" in owner) {
    const node = locateNode(project, owner.node)?.node;
    return node ? { ...defaultsOf(node.type), ...node.props } : null;
  }
  if (owner && "scene" in owner) {
    const scene = findScene(project, owner.scene);
    return scene ? settingsOf(SCENE_SETTINGS[sceneKind(scene)], scene.settings) : null;
  }
  return null;
}

/** The name the close dialog gives a target's transition. */
export function targetName(target: string): string {
  const { project } = store.state;
  const owner = ownerOf(target);
  if (owner && "node" in owner) return locateNode(project, owner.node)?.node.name ?? "";
  if (owner && "scene" in owner) return findScene(project, owner.scene)?.name ?? "";
  return "";
}

function prune() {
  let dropped = false;
  for (const target of drafts.keys())
    if (!storedValues(target)) {
      drafts.delete(target);
      dropped = true;
    }
  if (dropped) changed();
}

export const draftOf = (target: string): Values | undefined => drafts.get(target);

export function draftTargets(): string[] {
  prune();
  return [...drafts.keys()];
}

export const hasDrafts = () => draftTargets().length > 0;

export function setDraft(target: string, values: Values) {
  const stored = storedValues(target);
  if (!stored) return;
  const next = { ...drafts.get(target) };
  for (const [name, v] of Object.entries(values)) {
    if (JSON.stringify(stored[name]) === JSON.stringify(v)) delete next[name];
    else next[name] = v;
  }
  if (Object.keys(next).length) drafts.set(target, next);
  else drafts.delete(target);
  changed();
}

export function revertDraft(target: string) {
  if (drafts.delete(target)) changed();
}

export function revertAll() {
  if (!drafts.size) return;
  drafts.clear();
  changed();
}

function apply(targets: string[]) {
  const entries = targets.flatMap((t) => (drafts.has(t) ? [[t, drafts.get(t)!] as const] : []));
  if (!entries.length) return;
  store.together(() => {
    for (const [target, values] of entries) {
      const owner = ownerOf(target);
      if (owner && "node" in owner) {
        store.setProps(owner.node, values);
        const { running, live } = store.state;
        if (running && live?.[owner.node])
          for (const [k, v] of Object.entries(values)) setLiveProp(owner.node, k, v);
      } else if (owner && "scene" in owner)
        for (const [name, v] of Object.entries(values)) store.setSceneSetting(owner.scene, name, v);
    }
  });
  for (const [t] of entries) drafts.delete(t);
  changed();
}

export const applyAll = () => apply(draftTargets());
export const applyDraft = (target: string) => apply([target]);
