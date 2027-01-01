import { createChange, createSelection, definePrimitive } from "@ui-sdk/core";

export interface PickListOptions {
  /** The keys that are picked. */
  value: string[];
  onValueChange?: (value: string[]) => void;
  /** Every key that can be picked, in the order they show. */
  order: readonly string[];
}

/** Rows with a checkbox each: Shift picks a range, and the first box picks all of them. */
export const pickList = definePrimitive({
  name: "pick-list",
  options: { value: "value", onValueChange: "callback", order: "value" },
  controlled: ["value"],
  state: (options: PickListOptions) => ({ value: options.value, order: options.order }),
  sync: (options) => ({ value: options.value, order: options.order }),
  api: (context) => {
    const change = createChange(context);
    return createSelection(context, {
      key: "value",
      set: (value, details) => change("value", value, details),
      order: () => context.options().order,
      multiple: () => true,
    });
  },
  slots: (slot) => ({
    root: slot({
      on: {
        keydown: (event, { api }) => {
          const box = (event.target as Element).closest?.("[role=checkbox]");
          if (box && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "a") {
            event.preventDefault();
            api.toggleAll({ reason: "item-press", event });
          }
        },
      },
    }),
    box: slot<{ value: string }, { checked: boolean }>({
      props: { value: "string" },
      state: (state, { key }) => ({ checked: state.value.includes(key) }),
      attrs: (state, { key }) => ({
        type: "button",
        role: "checkbox",
        "aria-checked": String(state.value.includes(key)),
      }),
      on: {
        click: (event, { api, key }) => {
          const why = { reason: "item-press" as const, event };
          if (event.shiftKey) api.extend(key, why);
          else api.toggle(key, why);
        },
      },
    }),
    all: slot<object, { checked: boolean | "mixed" }>({
      state: (state) => ({ checked: allOf(state.value, state.order) }),
      attrs: (state) => ({
        type: "button",
        role: "checkbox",
        "aria-checked": String(allOf(state.value, state.order)),
      }),
      on: {
        click: (event, { api }) => api.toggleAll({ reason: "item-press", event }),
      },
    }),
  }),
});

const allOf = (value: string[], order: readonly string[]) =>
  value.length === 0 ? false : order.every((key) => value.includes(key)) || "mixed";
