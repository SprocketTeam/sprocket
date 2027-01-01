import { createChange, createReorder, definePrimitive, type ReorderDraft } from "@ui-sdk/core";
import { createParts } from "@sprocket/ui/lib/create-parts";

interface OrderState {
  order: string[];
  moving: ReorderDraft | null;
}

interface OrderOptions {
  order: string[];
  onOrderChange?: (order: string[]) => void;
}

const frameOrder = definePrimitive({
  name: "frame-order",
  options: { order: "value", onOrderChange: "callback" },
  state: (options: OrderOptions): OrderState => ({ order: options.order, moving: null }),
  sync: (options) => ({ order: options.order }),
  api: (context) => {
    const change = createChange(context);
    return {
      isMoving: () => !!context.store.get().moving,
      reorder: createReorder<OrderState>(context, {
        slot: "item",
        key: "order",
        draft: "moving",
        orientation: () => "horizontal",
        preview: true,
        set: (value, details) => change("order", value, details),
      }),
    };
  },
  slots: (slot) => ({
    root: slot<object, { order: string[] }>({
      state: (state, { api }) => ({ order: api.reorder.order(state) }),
    }),
    item: slot<{ value: string }>({
      props: { value: "string" },
      attrs: (state, { api, key }) => ({
        "aria-roledescription": "sortable frame",
        "data-moving": api.reorder.moving(state, key) ? "" : undefined,
        style: "touch-action:pan-x;user-select:none",
      }),
      on: {
        // Enter opens a frame, so only Space picks one up.
        keydown: (event, { api, key }) => {
          if (event.key !== "Enter" || api.isMoving()) api.reorder.keydown(event, key);
        },
        pointerdown: (event, { api, key }) => api.reorder.pointerdown(event, key),
      },
      bind: (el, part) => part.api.reorder.bind(el, part),
    }),
  }),
});

export const { Root: FrameOrder, Item: FrameOrderItem } = createParts(frameOrder, {
  root: "div",
  item: "button",
});
