import type { KeyboardEvent as ReactKeyboardEvent } from "react";

export type ListRow = "item" | "disabled" | "separator";
export type ListMove = "nextGroup" | "previousGroup" | "first" | "last";

export interface ListKeys {
  key: string;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
}

const isMac = () => /Mac|iPhone|iPad/.test(navigator.userAgent);

/**
 * ⌘ with an arrow (Ctrl elsewhere) goes to the next or previous group, and ⌥ (Alt) to the first or
 * last item. A row, like the menu bar, has no groups and leaves ⌘← and ⌘→ alone.
 */
export function listMove(
  e: ListKeys,
  axis: "vertical" | "horizontal" = "vertical",
  mac = isMac(),
): ListMove | null {
  const [back, on] = axis === "vertical" ? ["ArrowUp", "ArrowDown"] : ["ArrowLeft", "ArrowRight"];
  if ((e.key !== back && e.key !== on) || e.shiftKey) return null;
  if (e.altKey) return e.metaKey || e.ctrlKey ? null : e.key === on ? "last" : "first";
  if (axis === "horizontal" || e.metaKey !== mac || e.ctrlKey === mac) return null;
  return e.key === on ? "nextGroup" : "previousGroup";
}

/** Where a move lands, from row `at` (-1 when nothing is highlighted). -1 when nothing is enabled. */
export function listTarget(rows: readonly ListRow[], at: number, move: ListMove) {
  if (move === "first") return rows.indexOf("item");
  if (move === "last") return rows.lastIndexOf("item");
  const dir = move === "nextGroup" ? 1 : -1;
  return betweenDisabled(rows, at, dir) ?? groupStart(rows, at, dir);
}

/** From a group with nothing enabled to one beside it like that, so ⌘ doesn't jump over both. */
function betweenDisabled(rows: readonly ListRow[], at: number, dir: 1 | -1) {
  const groups: number[][] = [[]];
  rows.forEach((row, i) => (row === "separator" ? groups.push([]) : groups.at(-1)!.push(i)));
  const filled = groups.filter((group) => group.length);
  const here = filled.findIndex((group) => group.includes(at));
  const beside = here < 0 ? undefined : filled[here + dir];
  const off = (group: number[]) => group.every((i) => rows[i] === "disabled");
  return beside && off(filled[here]!) && off(beside) ? beside[0] : undefined;
}

// The first enabled item of the group before or after the one `at` is in, wrapping around. Up from
// inside the first group goes to its first item.
function groupStart(rows: readonly ListRow[], at: number, dir: 1 | -1) {
  const starts = [-1];
  let here = -1;
  rows.forEach((row, i) => {
    if (row === "separator") starts.push(-1);
    else if (row === "item" && starts.at(-1) === -1) starts[starts.length - 1] = i;
    if (i === at) here = starts.length - 1;
  });
  const count = starts.length;
  if (here < 0) here = dir > 0 ? -1 : count;
  else if (dir < 0 && at > starts[here]! && !starts.slice(0, here).some((i) => i >= 0))
    return starts[here]!;
  for (let step = 1; step <= count; step++) {
    const start = starts[(here + dir * step + count * 2) % count]!;
    if (start >= 0) return start;
  }
  return -1;
}

/** Keeps a handled key from the part it's on, the browser, and the shortcuts that listen on the page. */
export function takeKey(event: ReactKeyboardEvent) {
  event.preventDefault();
  // A submenu's keys also bubble to its parent menu.
  event.stopPropagation();
}

const ITEMS = '[role^="menuitem"], [role="option"]';
const ROWS = `${ITEMS}, [role="separator"], [role="group"]`;
const DISABLED = '[data-disabled], [aria-disabled="true"]';

// The list has no way to go to a row, so this presses the arrow as often as it takes. A menu's
// arrows stop on disabled items, and an option list's skip them.
function moveIn(
  list: ParentNode,
  keys: HTMLElement,
  move: ListMove,
  axis: "vertical" | "horizontal",
) {
  const rows = [...list.querySelectorAll<HTMLElement>(ROWS)];
  const isItem = (row: Element) => row.matches(ITEMS);
  // The menu bar highlights nothing: its open or last trigger has the focus.
  const isHere = (row: Element) =>
    axis === "horizontal"
      ? row === row.ownerDocument.activeElement
      : row.matches("[data-highlighted]");
  const at = rows.findIndex((row) => isItem(row) && isHere(row));
  const next = listTarget(
    rows.map((row) => (!isItem(row) ? "separator" : row.matches(DISABLED) ? "disabled" : "item")),
    at,
    move,
  );
  if (!rows[next]) return;
  const stops = rows.filter(
    (row) => isItem(row) && (row.role !== "option" || !row.matches(DISABLED)),
  );
  if (!stops.includes(rows[next])) return;
  // With nothing highlighted, the first arrow goes to the first row.
  const steps = stops.indexOf(rows[next]) - (at < 0 ? -1 : stops.indexOf(rows[at]!));
  const [back, on] = axis === "vertical" ? ["ArrowUp", "ArrowDown"] : ["ArrowLeft", "ArrowRight"];
  for (let i = 0; i < Math.abs(steps); i++) {
    // Focus follows the highlight in a menu, so it is on another row each time.
    keys.ownerDocument.activeElement?.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: steps > 0 ? on : back,
        bubbles: true,
        cancelable: true,
      }),
    );
  }
}

/** The keys of a menu, a select, or the menu bar, after its caller's own handler. */
export function listKeyDown<E extends ReactKeyboardEvent<HTMLElement>>(
  own: ((event: E) => void) | undefined,
  axis: "vertical" | "horizontal" = "vertical",
) {
  return (event: E) => {
    own?.(event);
    if (event.defaultPrevented) return;
    const move = listMove(event, axis);
    if (!move || !(event.target instanceof HTMLElement)) return;
    if (event.target.closest("input, textarea")) return;
    // A menu's keys also reach the bar it opened from.
    if (!event.currentTarget.contains(event.target)) return;
    takeKey(event);
    moveIn(event.currentTarget, event.target, move, axis);
  };
}

/** On the search box of a combobox, where focus stays in the box. */
export function moveInCombobox(event: ReactKeyboardEvent<HTMLInputElement>) {
  const move = listMove(event);
  const list = move && listOf(event.currentTarget);
  if (!move || !list) return;
  takeKey(event);
  moveIn(list, event.currentTarget, move, "vertical");
}

function listOf(input: HTMLElement) {
  const id = input.getAttribute("aria-controls");
  return id ? input.ownerDocument.getElementById(id) : null;
}
