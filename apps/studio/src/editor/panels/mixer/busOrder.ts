import { createChange, createReorder, definePrimitive, type ReorderDraft } from "@ui-sdk/core";
import { createParts } from "@sprocket/ui/lib/create-parts";

interface OrderState {
  order: string[];
  moving: ReorderDraft | null;
}

interface OrderOptions {
  /** Every bus by name, Master first. */
  order: string[];
  onOrderChange?: (order: string[]) => void;
}

const busOrder = definePrimitive({
  name: "bus-order",
  options: { order: "value", onOrderChange: "callback" },
  state: (options: OrderOptions): OrderState => ({ order: options.order, moving: null }),
  sync: (options) => ({ order: options.order }),
  api: (context) => {
    const change = createChange(context);
    return {
      reorder: createReorder<OrderState>(context, {
        slot: "strip",
        key: "order",
        draft: "moving",
        orientation: () => "horizontal",
        preview: true,
        disabled: (item) => item.key === context.store.get().order[0],
        // Master stays first, wherever the others are dropped.
        set: (value, details) => {
          const [first] = context.store.get().order;
          return change("order", [first!, ...value.filter((b) => b !== first)], details);
        },
      }),
    };
  },
  slots: (slot) => ({
    root: slot<object, { order: string[] }>({
      state: (state, { api }) => ({ order: api.reorder.order(state) }),
    }),
    strip: slot<{ value: string }>({
      props: { value: "string" },
      attrs: (state, { api, key }) => ({
        "data-moving": api.reorder.moving(state, key) ? "" : undefined,
      }),
      bind: (el, part) => part.api.reorder.bind(el, part),
    }),
    handle: slot<{ value: string }>({
      props: { value: "string" },
      attrs: () => ({ type: "button", style: "touch-action:none" }),
      on: {
        keydown: (event, { api, key }) => void api.reorder.keydown(event, key),
        pointerdown: (event, { api, key }) => api.reorder.pointerdown(event, key),
      },
    }),
  }),
});

export const {
  Root: BusOrder,
  Strip: BusOrderStrip,
  Handle: BusOrderHandle,
} = createParts(busOrder, { root: "div", strip: "section", handle: "button" });
