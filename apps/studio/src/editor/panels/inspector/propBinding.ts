import { createContext, useContext, type ReactNode } from "react";
import { defaultsOf } from "../../../project/style.ts";
import {
  isStyleProp,
  styledProps,
  type PropSpec,
  type PropValue,
  type SceneNode,
} from "../../../project/model.ts";
import { editState } from "../../../project/editState.ts";
import { copyOf } from "../../../project/spawned.ts";
import { store, useStudio } from "../../../project/store.ts";
import { changeProps } from "../../scene/changeProps.ts";
import { setLiveProp } from "../../scene/runner.ts";

/** Where prop rows read and write when it isn't the node itself, like a style file. */
export interface PropTarget {
  read: (name: string) => PropValue | undefined;
  set: (values: Record<string, PropValue>) => void;
  reset: (names: string[]) => void;
  /** Several nodes at once: which props differ, and changes that keep the differences. */
  many?: {
    mixed: (name: string) => boolean;
    /** Moves every node by how far this takes the first one. */
    shift: (values: Record<string, number>) => void;
    /** How far a drag has moved a prop so far, like +12; undefined when it isn't being dragged. */
    moved: (name: string) => string | undefined;
    /** Remembers the values now, for Escape to put back. */
    save: (names: string[]) => () => void;
  };
}

export const PropTargetContext = createContext<PropTarget | null>(null);

/** A button at the end of a row, for the props it shows. */
export const RowActionContext = createContext<((names: string[]) => ReactNode) | null>(null);

export const useRowAction = (names: string[]) => useContext(RowActionContext)?.(names);

export function usePropBinding(node: SceneNode, prop: PropSpec) {
  const { read, set, reset, many } = usePropsBinding(node);
  return {
    many,
    value: read(prop.name) ?? prop.default,
    set: (v: PropValue) => set({ [prop.name]: v }),
    reset: () => reset([prop.name], prop.default),
  };
}

export function usePropsBinding(node: SceneNode) {
  const target = useContext(PropTargetContext);
  const live = useStudio((s) => editState(s).live?.[node.id] ?? undefined);
  const styles = useStudio((s) => s.project.styles);
  const defaults = defaultsOf(node.type);
  const copy = copyOf(node.id) !== null;
  if (target)
    return {
      read: (name: string) => target.read(name) ?? defaults[name],
      set: target.set,
      reset: (names: string[]) => target.reset(names),
      many: target.many,
    };
  // In a running game it shows (and edits) what the game shows; otherwise the design.
  const props = live ?? node.props;
  const styled = live ? {} : styledProps({ styles }, node);
  const read = (name: string) => props[name] ?? styled[name] ?? defaults[name];
  const set = (values: Record<string, PropValue>) => {
    changeProps(node.id, values);
    if (live && !copy) for (const [k, v] of Object.entries(values)) setLiveProp(node.id, k, v);
  };
  // A style prop resets by leaving the node, so its styles show again.
  const reset = (names: string[], fallback?: PropValue) => {
    const style = names.filter((n) => isStyleProp(node.type, n));
    if (copy)
      return set(Object.fromEntries(names.map((n) => [n, node.props[n] ?? defaults[n] ?? ""])));
    store.together(() => {
      for (const name of style) store.unsetProp(node.id, name);
      const rest = names.filter((n) => !style.includes(n));
      if (rest.length)
        set(Object.fromEntries(rest.map((n) => [n, fallback ?? defaults[n] ?? ""] as const)));
    });
    if (live)
      for (const name of style)
        setLiveProp(node.id, name, styledProps({ styles }, node)[name] ?? defaults[name] ?? "");
  };
  return { read, set, reset, many: undefined };
}
