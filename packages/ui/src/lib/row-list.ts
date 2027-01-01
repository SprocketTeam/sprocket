import {
  createAutoScroll,
  createChange,
  createLasso,
  createRovingFocus,
  createSelection,
  createTreeReorder,
  createTypeahead,
  definePrimitive,
  isTypeaheadKey,
  labelOf,
  live,
  nearestInDirection,
  selects,
  type LassoDraft,
  type TreeReorderDraft,
  type TreeReorderRow,
} from "@ui-sdk/core";

/** One row of a list or a tree, as data, so keys reach rows that aren't rendered. */
export interface PickRow {
  key: string;
  /** What typing matches and screen readers hear in a move. */
  label: string;
  depth?: number;
  /** Whether a branch is open. Leave it out for a row with nothing inside. */
  open?: boolean;
  /** Shown, but keys and selection pass over it. */
  skip?: boolean;
}

export interface PickMove {
  parent: string | null;
  /** Its place among the parent's rows, from 0. */
  index: number;
  /** Every row in its new place. */
  rows: readonly TreeReorderRow[];
}

export interface PickDetails {
  reason: string;
  event?: Event;
  /** The row that was picked last, which a panel shows. */
  key: string | null;
  cancel: () => void;
}

export interface RowListOptions {
  /** The picked keys. */
  value?: string[];
  onValueChange?: (value: string[], details: PickDetails) => void;
  /** "none" is for rows that only do something, like search results. */
  mode?: "none" | "single" | "multiple";
  /** With `false`, plain arrows only move the focus, and Space picks. */
  pickOnMove?: boolean;
  /** "grid" is for tiles that wrap: Up and Down go to the row of tiles above or below. */
  layout?: "list" | "grid";
  /** Every row that shows, in order. Without it, the rendered items are the list. */
  rows?: readonly PickRow[];
  onOpenChange?: (keys: string[], open: boolean) => void;
  /** Lets Space pick a row up, and the arrows move and nest it. `false` puts it back. */
  onReorder?: (key: string, to: PickMove) => boolean;
  canReorder?: (key: string) => boolean;
  /** Runs before the list's own keys, which `preventDefault` stops. */
  onItemKeyDown?: (event: KeyboardEvent, key: string) => void;
  /** Lets a mouse or a pen draw a box from empty space. */
  lasso?: boolean;
  /** Scrolls to a row that may not be rendered. */
  onReveal?: (key: string) => void;
}

interface PickState {
  value: string[];
  focused: string | null;
  lasso: LassoDraft | null;
  rows: TreeReorderRow[];
  moving: TreeReorderDraft | null;
}

const NONE: string[] = [];
const NO_ROWS: TreeReorderRow[] = [];
const EDGE = 24;
const INTERACTIVE = "button, input, textarea, select, a, [contenteditable]";

const depths = new WeakMap<readonly PickRow[], TreeReorderRow[]>();
function depthsOf(rows: readonly PickRow[] | undefined) {
  if (!rows) return NO_ROWS;
  let list = depths.get(rows);
  if (!list) depths.set(rows, (list = rows.map((r) => ({ key: r.key, depth: r.depth ?? 0 }))));
  return list;
}

/** Whether keys go into a text field, where ⌘A means its text. */
export const isTyping = (target: EventTarget | null) =>
  target instanceof Element &&
  !!target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])');

export const isSelectAll = (e: {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}) => (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "a";

/** A right-click keeps a selection it lands in. Anywhere else it picks just that row. */
export const pickedForMenu = (value: readonly string[], key: string) =>
  value.includes(key) ? [...value] : [key];

const DIRECTIONS: Partial<Record<string, [number, number]>> = {
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

type Box = { left: number; top: number; right: number; bottom: number };

/** Where Up or Down lands in tiles that wrap: the nearest row that way, then the nearest tile in it. */
export function tileInDirection(
  from: Box,
  tiles: readonly { key: string; rect: Box }[],
  direction: [number, number],
) {
  const down = direction[1] > 0;
  const middle = (r: Box) => (r.top + r.bottom) / 2;
  const past = tiles.filter(({ rect }) =>
    down ? rect.top >= from.bottom - 1 : rect.bottom <= from.top + 1,
  );
  if (!past.length) return undefined;
  const nearest = Math.min(...past.map(({ rect }) => Math.abs(middle(rect) - middle(from))));
  // Only the column decides within a row, so every tile of it is as far down.
  const row = past
    .filter(({ rect }) => Math.abs(middle(rect) - middle(from)) <= nearest + 1)
    .map(({ key, rect }) => ({
      key,
      rect: { ...rect, top: down ? 1 : -1, bottom: down ? 1 : -1 },
    }));
  return nearestInDirection({ ...from, top: 0, bottom: 0 }, row, direction);
}

export const rowList = definePrimitive({
  name: "row-list",
  options: {
    value: "value",
    onValueChange: "callback",
    mode: "string",
    pickOnMove: "boolean",
    layout: "string",
    rows: "value",
    onOpenChange: "callback",
    onReorder: "action",
    canReorder: "value",
    onItemKeyDown: "callback",
    lasso: "boolean",
    onReveal: "callback",
  },
  controlled: ["value"],
  state: (options: RowListOptions): PickState => ({
    value: options.value ?? NONE,
    focused: null,
    lasso: null,
    rows: depthsOf(options.rows),
    moving: null,
  }),
  sync: (options) => ({ value: options.value ?? NONE, rows: depthsOf(options.rows) }),
  live: ["lasso"],
  api: (context) => {
    const { store, options } = context;
    const change = createChange(context);
    const typeahead = createTypeahead();
    let picked: string | null = null;
    const set = (value: string[], details: { reason: string; event?: Event }) =>
      change("value", value, { ...details, key: picked } as never);

    const rowOf = (key: string) => options().rows?.find((r) => r.key === key);
    const order = (): string[] =>
      options()
        .rows?.filter((r) => !r.skip)
        .map((r) => r.key) ?? roving.items().map((item) => item.key);

    const roving = createRovingFocus<PickState, { value: string }>(context, {
      slot: "item",
      key: "focused",
      reveal: (key) => options().onReveal?.(key),
      // The picked row holds the tab stop until focus has been in the list.
      preferred: (item) => store.get().value.at(-1) === item.key,
      move(event, { from, items, rtl }) {
        if (event.ctrlKey || event.metaKey) return undefined;
        const grid = options().layout === "grid";
        const keys = order();
        const at = keys.indexOf(from.key);
        const to = (index: number) => keys[Math.max(0, Math.min(keys.length - 1, index))];
        if (event.key === "Home") return to(0);
        if (event.key === "End") return to(keys.length - 1);
        const up = DIRECTIONS[event.key];
        if (up && grid) {
          const tiles = items.map(({ key, el }) => ({ key, rect: el.getBoundingClientRect() }));
          return tileInDirection(from.el.getBoundingClientRect(), tiles, up) ?? from.key;
        }
        if (up) return to(at + up[1]);
        if (grid && (event.key === "ArrowLeft" || event.key === "ArrowRight"))
          return to(at + ((event.key === "ArrowRight") === rtl ? -1 : 1));
        if (!grid && (event.key === "PageDown" || event.key === "PageUp")) {
          const page = Math.max(1, Math.floor(viewOf(from.el) / from.el.offsetHeight) - 1);
          return to(at + (event.key === "PageDown" ? page : -page));
        }
        return undefined;
      },
    });

    const selection = createSelection(context, {
      key: "value",
      set,
      order,
      multiple: () => options().mode === "multiple",
      selectable: (key) => !rowOf(key)?.skip,
    });

    const follow = (key: string, from: string, shift: boolean, event?: Event) => {
      if ((options().mode ?? "none") === "none") return;
      const ranged = shift && options().mode === "multiple";
      if (!ranged && options().pickOnMove === false) return selection.setAnchor(key);
      picked = key;
      const why = { reason: "list-navigation", event } as const;
      if (ranged) selection.extend(key, { ...why, from, additive: false });
      else selection.choose(key, why);
    };
    const goTo = (key: string, from: string, event: KeyboardEvent) => {
      event.preventDefault();
      roving.focus(key);
      follow(key, from, false, event);
    };

    function type(event: KeyboardEvent, key: string) {
      event.preventDefault();
      const rows = options().rows?.filter((r) => !r.skip);
      const items = rows ?? roving.items().map((i) => ({ key: i.key, label: labelIn(i.el) }));
      const labels = items.map((r) => r.label);
      const at = typeahead(
        event.key,
        labels,
        items.findIndex((r) => r.key === key),
      );
      if (at >= 0) goTo(items[at]!.key, key, event);
    }

    /** Right and Left open and close a branch, or go into it and out of it. */
    function branch(event: KeyboardEvent, key: string) {
      const { rows, onOpenChange } = options();
      if (!rows || !onOpenChange || event.altKey || event.ctrlKey || event.metaKey) return false;
      const at = rows.findIndex((r) => r.key === key);
      const row = rows[at];
      if (!row) return false;
      const depth = row.depth ?? 0;
      if (event.key === "ArrowRight") {
        const next = rows.slice(at + 1).find((r) => !r.skip);
        if (row.open === false) onOpenChange([key], true);
        else if (row.open && next && (next.depth ?? 0) > depth) goTo(next.key, key, event);
      } else if (event.key === "ArrowLeft") {
        const parent = rows.slice(0, at).findLast((r) => (r.depth ?? 0) < depth);
        if (row.open) onOpenChange([key], false);
        else if (parent && !parent.skip) goTo(parent.key, key, event);
      } else if (event.key === "*") {
        let first = at;
        while (first > 0 && (rows[first - 1]!.depth ?? 0) >= depth) first--;
        const closed: string[] = [];
        for (let i = first; i < rows.length && (rows[i]!.depth ?? 0) >= depth; i++)
          if ((rows[i]!.depth ?? 0) === depth && rows[i]!.open === false) closed.push(rows[i]!.key);
        if (closed.length) onOpenChange(closed, true);
      } else return false;
      event.preventDefault();
      return true;
    }

    const tree = createTreeReorder<PickState>(context, {
      key: "rows",
      draft: "moving",
      set: (rows, { key, parent, index }) =>
        options().onReorder?.(key, { parent, index, rows }) ?? false,
      disabled: (key) => options().canReorder?.(key) === false,
      label: (key) => rowOf(key)?.label,
    });

    const lasso = createLasso(context, {
      slot: "item",
      draft: "lasso",
      // ⌘ and Ctrl add to the selection too, as a click with them does.
      selected: () => base,
      set: (keys, details) => {
        picked = keys.at(-1) ?? null;
        return set([...new Set([...base, ...keys])], details);
      },
      selectable: (key) => !rowOf(key)?.skip,
    });
    let base: string[] = [];
    let origin = { x: 0, y: 0 };
    let stopLasso: (() => void) | undefined;
    context.onDestroy(() => stopLasso?.());

    /** Follows a press on empty space. createLasso measures once, so a move after a scroll is sent again as if the page had been this tall. */
    function draw(event: PointerEvent, surface: HTMLElement) {
      stopLasso?.();
      const doc = surface.ownerDocument;
      const view = doc.defaultView ?? window;
      base = event.shiftKey || event.metaKey || event.ctrlKey ? store.get().value : [];
      origin = { x: surface.scrollLeft, y: surface.scrollTop };
      let last: PointerEvent | undefined;
      const resent = new WeakSet<Event>();
      const resend = () => {
        if (!last || !store.get().lasso) return;
        const moved = new view.PointerEvent("pointermove", {
          bubbles: true,
          pointerId: last.pointerId,
          pointerType: last.pointerType,
          buttons: last.buttons,
          clientX: last.clientX + surface.scrollLeft - origin.x,
          clientY: last.clientY + surface.scrollTop - origin.y,
        });
        resent.add(moved);
        doc.dispatchEvent(moved);
      };
      const scroll = createAutoScroll({ edge: EDGE, speed: 20 });
      const onMove = (move: PointerEvent) => {
        if (resent.has(move) || move.pointerId !== event.pointerId) return;
        last = move;
        if (store.get().lasso) scroll.update(move.clientX, move.clientY);
        if (surface.scrollLeft === origin.x && surface.scrollTop === origin.y) return;
        move.stopImmediatePropagation();
        resend();
      };
      const stop = (up?: PointerEvent) => {
        if (up && up.pointerId !== event.pointerId) return;
        scroll.stop();
        view.removeEventListener("pointermove", onMove, true);
        view.removeEventListener("pointerup", stop, true);
        view.removeEventListener("pointercancel", stop, true);
        surface.removeEventListener("scroll", resend);
        stopLasso = undefined;
      };
      stopLasso = () => stop();
      view.addEventListener("pointermove", onMove, true);
      view.addEventListener("pointerup", stop, true);
      view.addEventListener("pointercancel", stop, true);
      surface.addEventListener("scroll", resend);
      lasso.pointerdown(event, surface);
    }

    const onEmpty = (event: Event, root: HTMLElement | undefined) =>
      !!root &&
      event.target instanceof Element &&
      root.contains(event.target) &&
      !event.target.closest(`[data-slot="row-list-item"], ${INTERACTIVE}`);

    return {
      roving,
      tree,
      order,
      /** Moves the tab stop to a row that was picked somewhere else. */
      stopAt(key: string) {
        if (store.get().focused !== key) roving.remember(key);
      },
      /** The row that has the tab stop, for a list that only renders some. */
      focusedKey: () => store.get().focused,
      isPicked: (state: PickState, key: string) =>
        state.lasso ? base.includes(key) || lasso.touches(state, key) : state.value.includes(key),
      lassoStyle(state: PickState) {
        const { lasso: box } = state;
        if (!box) return "display:none";
        return `left:${box.left + origin.x}px;top:${box.top + origin.y}px;width:${box.right - box.left}px;height:${box.bottom - box.top}px`;
      },
      click(event: MouseEvent, key: string) {
        const mode = options().mode ?? "none";
        if (mode === "none" || isTyping(event.target)) return;
        const why = { reason: "item-press", event } as const;
        const toggle = event.metaKey || event.ctrlKey;
        const from = store.get().focused;
        picked = key;
        if (mode === "single" || (!toggle && !event.shiftKey)) selection.choose(key, why);
        else if (event.shiftKey) selection.extend(key, { ...why, from, additive: toggle });
        else selection.toggle(key, why);
      },
      keydown(event: KeyboardEvent, el: HTMLElement, key: string) {
        if (event.defaultPrevented || isTyping(event.target)) return;
        // Menus and dialogs open elsewhere, but their events still come here through React.
        if (!(event.target instanceof Node) || !el.contains(event.target)) return;
        if (store.get().moving) return void tree.keydown(event, key);
        if (typeahead.active() && isTypeaheadKey(event)) return type(event, key);
        const pressesButton = event.target !== el && (event.key === "Enter" || event.key === " ");
        if (pressesButton) return;
        options().onItemKeyDown?.(event, key);
        if (event.defaultPrevented) return;
        if (event.key === " " && options().onReorder && tree.keydown(event, key)) return;
        if (event.key === " " && options().pickOnMove === false && options().mode === "multiple") {
          event.preventDefault();
          picked = key;
          return selection.toggle(key, { reason: "item-press", event });
        }
        if (branch(event, key)) return;
        const moved = roving.keydown(event, el);
        if (moved) follow(moved.key, moved.from, moved.shift, event);
        else if (isTypeaheadKey(event) && event.key !== " ") type(event, key);
      },
      rootKeydown(event: KeyboardEvent, el: HTMLElement) {
        if (event.defaultPrevented || isTyping(event.target)) return;
        if (!(event.target instanceof Node) || !el.contains(event.target)) return;
        const { mode } = options();
        if (isSelectAll(event) && mode === "multiple") {
          event.preventDefault();
          const all = order();
          picked = store.get().focused;
          const { value } = store.get();
          if (all.some((key) => !value.includes(key)))
            selection.toggleAll({ reason: "list-navigation", event });
          return;
        }
        // The list itself has focus after a press on empty space.
        if (event.target !== el || !/^(Arrow|Home$|End$)/.test(event.key)) return;
        if (event.altKey || event.metaKey || event.ctrlKey) return;
        const all = order();
        const { focused } = store.get();
        const last = event.key === "End" || event.key === "ArrowUp" || event.key === "ArrowLeft";
        const key = focused && all.includes(focused) ? focused : all.at(last ? -1 : 0);
        if (key) goTo(key, key, event);
      },
      pointerdown(event: PointerEvent, el: HTMLElement) {
        if (!options().lasso || event.pointerType === "touch" || event.button !== 0) return;
        if (!onEmpty(event, el)) return;
        const box = el.getBoundingClientRect();
        const onScrollbar =
          event.clientX - box.left > el.clientWidth || event.clientY - box.top > el.clientHeight;
        if (onScrollbar) return;
        draw(event, el);
        el.focus({ preventScroll: true });
      },
      rootClick(event: MouseEvent, el: HTMLElement) {
        if ((options().mode ?? "none") === "none" || !onEmpty(event, el)) return;
        if (event.shiftKey || event.metaKey || event.ctrlKey) return;
        picked = null;
        if (store.get().value.length) set([], { reason: "outside-press", event });
      },
    };
  },
  slots: (slot) => ({
    root: slot<
      object,
      { rows: readonly TreeReorderRow[]; focused: string | null; moving: string | null }
    >({
      state: (state, { api }) => ({
        rows: api.tree.rows(state),
        focused: state.focused,
        moving: state.moving?.key ?? null,
      }),
      on: {
        keydown: (event, { el, api }) => api.rootKeydown(event, el!),
        pointerdown: (event, { el, api }) => api.pointerdown(event, el!),
        click: (event, { el, api }) => api.rootClick(event, el!),
      },
    }),
    item: slot<{ value: string; label?: string }>({
      props: { value: "string", label: "string" },
      // A click in a list of thousands only reaches the rows it changes.
      selects: selects({ focused: ({ key }) => [key, null], value: ({ key }) => [key] }),
      attrs: (state, part) => ({
        tabindex: part.api.roving.tabIndex(state, part),
        "data-key": part.key,
        "data-label": part.props.label,
        "data-moving": part.api.tree.moving(state, part.key) ? "" : undefined,
      }),
      live: live((state, { api, key }) => ({
        "data-picked": api.isPicked(state, key) ? "" : undefined,
      })),
      on: {
        click: (event, { api, key }) => api.click(event, key),
        keydown: (event, { el, api, key }) => api.keydown(event, el!, key),
      },
      bind: (el, part) => {
        const leave = [part.api.roving.bind(el, part), part.api.tree.bind(el, part.key)];
        return () => leave.forEach((stop) => stop());
      },
    }),
    lasso: slot({
      attrs: () => ({ "aria-hidden": "true" }),
      live: live((state, { api }) => ({ style: api.lassoStyle(state) })),
    }),
  }),
});

const labelIn = (el: HTMLElement) => el.dataset.label ?? labelOf(el);

function viewOf(el: HTMLElement) {
  for (let up = el.parentElement; up; up = up.parentElement)
    if (up.scrollHeight > up.clientHeight && /auto|scroll/.test(getComputedStyle(up).overflowY))
      return up.clientHeight;
  return el.offsetHeight * 10;
}
