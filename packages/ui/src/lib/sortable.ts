import {
  createChange,
  createReorder,
  definePrimitive,
  elements,
  type ReorderDraft,
} from "@ui-sdk/core";
import { flushSync } from "react-dom";

export interface SortableOptions {
  /** Each item's key, in order. */
  value: string[];
  onValueChange?: (value: string[], details: { cancel: () => void }) => void;
  disabled?: boolean;
  /** Items that can't be picked up. */
  fixed?: readonly string[];
  /** What screen readers call an item. */
  label?: (key: string) => string | undefined;
}

type SortableState = { value: string[]; moving: ReorderDraft | null };

// Rows go to their new places by CSS transition, as in `motion-reorder`.
function glide(rows: () => { key: string; el: HTMLElement }[], commit: () => void) {
  const before = new Map(rows().map(({ key, el }) => [key, el.getBoundingClientRect().top]));
  flushSync(commit);
  const moved = rows().flatMap(({ key, el }) => {
    el.style.transition = "none";
    el.style.translate = "";
    const by = (before.get(key) ?? NaN) - el.getBoundingClientRect().top;
    return by ? [{ el, by }] : [{ el, by: 0 }];
  });
  for (const { el, by } of moved) if (by) el.style.translate = `0 ${by}px`;
  moved[0]?.el.getBoundingClientRect();
  for (const { el } of moved) {
    el.style.transition = "";
    el.style.translate = "";
  }
}

export const sortable = definePrimitive({
  name: "sortable",
  options: {
    value: "value",
    onValueChange: "callback",
    disabled: "boolean",
    fixed: "value",
    label: "value",
  },
  controlled: ["value"],
  state: (options: SortableOptions): SortableState => ({ value: options.value, moving: null }),
  sync: (options) => ({ value: options.value }),
  api: (context) => {
    const change = createChange(context);
    return createReorder(context, {
      slot: "item",
      key: "value",
      draft: "moving",
      preview: true,
      set: (value, details) => change("value", value, details),
      disabled: ({ key }) => {
        const { disabled, fixed } = context.options();
        return !!disabled || !!fixed?.includes(key);
      },
      label: (key) => context.options().label?.(key),
      step: (commit) => glide(() => elements(context, "item"), commit),
    });
  },
  slots: (slot) => ({
    root: slot<object, { order: string[]; moving: string | null }>({
      state: (state, { api }) => ({ order: api.order(state), moving: state.moving?.key ?? null }),
    }),
    item: slot<{ value: string }, { moving: boolean }>({
      props: { value: "string" },
      state: (state, { api, key }) => ({ moving: api.moving(state, key) }),
      attrs: (state, { api, key }) => ({
        "data-dragging": api.dragging(state, key) ? "" : undefined,
        "data-moving": api.moving(state, key) ? "" : undefined,
      }),
      bind: (el, part) => part.api.bind(el, part),
    }),
    handle: slot<{ value: string }>({
      props: { value: "string" },
      attrs: (state, { api, key }) => ({
        type: "button",
        "aria-pressed": String(api.moving(state, key)),
        style: "touch-action:none",
      }),
      on: {
        keydown: (event, { api, key }) => void api.keydown(event, key),
        pointerdown: (event, { api, key }) => api.pointerdown(event, key),
      },
    }),
  }),
});
