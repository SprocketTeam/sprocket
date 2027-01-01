import {
  classChain,
  isStyleProp,
  locateNode,
  modifierProps,
  modifiersOf,
  nodeClass,
  propShown,
  specOf,
  styledProps,
  TRANSITION_OPTIONS,
  type Project,
  type PropSpec,
  type PropValue,
  type SceneNode,
} from "../../../project/model.ts";
import { editState } from "../../../project/editState.ts";
import { createRequest } from "../../../extensions/requests.ts";
import { store } from "../../../project/store.ts";
import { defaultsOf, naturalBox, naturalRadius } from "../../../project/style.ts";
import { setLiveProp } from "../../scene/runner.ts";
import { isListKind } from "./arrayPage.ts";
import type { PropTarget } from "./propBinding.ts";

// Several nodes in the Inspector: the props they all have, read from the first and set on every one.

type Live = Record<string, Record<string, PropValue> | undefined> | null | undefined;
type Styles = Pick<Project, "styles">;

const valueOf = (styles: Styles, live: Live, node: SceneNode, name: string) => {
  const now = live?.[node.id];
  return (
    (now ?? node.props)[name] ??
    (now ? undefined : styledProps(styles, node)[name]) ??
    defaultsOf(node.type)[name]
  );
};

// These edit one node's own children or open one node's page.
const single = (prop: PropSpec) =>
  isListKind(prop.kind) ||
  prop.name === "animation" ||
  prop.name === "transition" ||
  TRANSITION_OPTIONS.has(prop.name);

/** The props every node has, under the class or modifier they come from. */
export function sharedProps(styles: Styles, live: Live, nodes: SceneNode[]) {
  const first = nodes[0]!;
  const rest = nodes.slice(1);
  const values = nodes.map(
    (node) =>
      new Proxy({} as Record<string, PropValue | undefined>, {
        get: (_, name) => valueOf(styles, live, node, String(name)),
      }),
  );
  const everyHas = (prop: PropSpec) =>
    !single(prop) &&
    rest.every((n) => specOf(n).props.some((p) => p.name === prop.name && p.kind === prop.kind));
  const shown = (prop: PropSpec) => everyHas(prop) && values.every((v) => propShown(prop, v));
  const chain = classChain(first.type).filter((name) =>
    rest.every((n) => classChain(n.type).includes(name)),
  );
  const owner = (prop: PropSpec) =>
    chain.findLast((name) => nodeClass(name).props?.some((own) => own.name === prop.name));
  const specs = specOf(first).props;
  return {
    type: chain.at(-1)!,
    classes: chain
      .map((name) => ({ name, props: specs.filter((p) => owner(p) === name && shown(p)) }))
      .filter((g) => g.props.length > 0),
    modifiers: modifiersOf(first)
      .filter((name) => rest.every((n) => modifiersOf(n).includes(name)))
      .map((name) => ({ name, props: modifierProps(first.type, name).filter(shown) }))
      .filter((g) => g.props.length > 0),
    styles: specs.filter((p) => isStyleProp(first.type, p.name) && everyHas(p)),
  };
}

const nodesNow = (ids: string[]) =>
  ids.flatMap((id) => locateNode(store.state.project, id)?.node ?? []);

function change(changes: Map<string, Record<string, PropValue>>) {
  store.setPropsOn(changes);
  const live = editState(store.state).live;
  for (const [id, props] of changes)
    if (live?.[id]) for (const [k, v] of Object.entries(props)) setLiveProp(id, k, v);
}

// An empty number stands for the node's usual one.
function numberOf(node: SceneNode, name: string) {
  const value = valueOf(store.state.project, editState(store.state).live, node, name);
  if (typeof value === "number") return value;
  const usual =
    name === "borderRadius" ? naturalRadius(node.type) : naturalBox(node.type, name, node.props);
  return Number(usual) || 0;
}

const tidy = (n: number) => Math.round(n * 1e6) / 1e6;

interface Drag {
  from: Record<string, number>;
  by: Record<string, number>;
}

/** The drag that is moving several nodes now: where the first one started, and how far it has gone. */
export const dragging = createRequest<Drag | null>(null);

function noteDrag(first: SceneNode, values: Record<string, number>) {
  const at = dragging.get();
  const from =
    at?.from ?? Object.fromEntries(Object.keys(values).map((k) => [k, numberOf(first, k)]));
  const by = Object.fromEntries(
    Object.entries(values).map(([k, v]) => [k, tidy(v - (from[k] ?? v))]),
  );
  dragging.set({ from, by });
  if (at || typeof window === "undefined") return;
  const ended = new AbortController();
  const { signal } = ended;
  const end = () => {
    ended.abort();
    dragging.set(null);
  };
  window.addEventListener("pointerup", end, { signal });
  window.addEventListener("pointercancel", end, { signal });
  window.addEventListener("keydown", (e) => e.key === "Escape" && end(), { signal, capture: true });
  // Escape can end pointer lock without a key event.
  document.addEventListener("pointerlockchange", () => document.pointerLockElement || end(), {
    signal,
  });
}

const signed = (n: number) => `${n < 0 ? "-" : "+"}${Math.abs(n)}`;

export function targetFor(
  styles: Styles,
  live: Live,
  nodes: SceneNode[],
  drag: Drag | null = null,
): PropTarget {
  const ids = nodes.map((n) => n.id);
  const read = (node: SceneNode, name: string) => valueOf(styles, live, node, name);
  const setAll = (values: Record<string, PropValue>) =>
    change(new Map(nodesNow(ids).map((n) => [n.id, values])));
  return {
    read: (name) => read(nodes[0]!, name),
    set: setAll,
    reset: (names) =>
      store.together(() => {
        const rest = new Map<string, Record<string, PropValue>>();
        for (const node of nodesNow(ids)) {
          const defaults = defaultsOf(node.type);
          const own = names.filter((n) => !isStyleProp(node.type, n));
          if (own.length)
            rest.set(node.id, Object.fromEntries(own.map((n) => [n, defaults[n] ?? ""])));
          const running = editState(store.state).live?.[node.id];
          for (const name of names) {
            if (own.includes(name)) continue;
            store.unsetProp(node.id, name);
            if (running)
              setLiveProp(
                node.id,
                name,
                styledProps(store.state.project, node)[name] ?? defaults[name] ?? "",
              );
          }
        }
        change(rest);
      }),
    many: {
      mixed: (name) => {
        const first = JSON.stringify(read(nodes[0]!, name));
        return nodes.some((n) => JSON.stringify(read(n, name)) !== first);
      },
      shift: (values) => {
        const now = nodesNow(ids);
        const first = now[0];
        if (!first) return;
        noteDrag(first, values);
        const by = Object.entries(values).map(([k, v]) => [k, v - numberOf(first, k)] as const);
        change(
          new Map(
            now.map((node) => [
              node.id,
              Object.fromEntries(
                by.map(([k, d]) => {
                  const spec = specOf(node).props.find((p) => p.name === k);
                  const { min = -Infinity, max = Infinity } = spec?.kind === "number" ? spec : {};
                  return [k, Math.min(max, Math.max(min, tidy(numberOf(node, k) + d)))];
                }),
              ),
            ]),
          ),
        );
      },
      moved: (name) => {
        const by = drag?.by[name];
        return by === undefined ? undefined : signed(by);
      },
      save: (names) => {
        const was = new Map(
          nodesNow(ids).map((node) => [
            node.id,
            Object.fromEntries(
              names.map((n) => [
                n,
                valueOf(store.state.project, editState(store.state).live, node, n) ?? "",
              ]),
            ),
          ]),
        );
        return () => change(was);
      },
    },
  };
}
