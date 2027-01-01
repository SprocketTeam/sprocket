import { listMove, type ListKeys } from "@sprocket/ui/lib/list-keys";
import type { Completion } from "../../blocks/completion.ts";

export interface Row {
  item: Completion;
  subgroup?: string;
}

export interface Section {
  name: string;
  rows: Row[];
}

/** One row of the add block menu's list, as the virtualizer sees it. */
export type Line =
  | { kind: "section"; key: string; section: number; name: string }
  | { kind: "subgroup"; key: string; section: number; run: number; name: string }
  | {
      kind: "item";
      key: string;
      section: number;
      /** The line of the subgroup heading this row sits under. */
      run: number | undefined;
      item: Completion;
      /** Index in `MenuLayout.items`, which is what the combobox navigates. */
      index: number;
      position: number;
      of: number;
    };

export interface MenuLayout {
  lines: Line[];
  /** The rows in the order they show. */
  items: Completion[];
  names: string[];
  headers: number[];
  firstItem: number[];
  lineOfItem: number[];
}

export function layoutMenu(sections: Section[]): MenuLayout {
  const layout: MenuLayout = {
    lines: [],
    items: [],
    names: [],
    headers: [],
    firstItem: [],
    lineOfItem: [],
  };
  const { lines } = layout;
  sections.forEach((section, s) => {
    layout.names.push(section.name);
    layout.headers.push(lines.length);
    layout.firstItem.push(layout.items.length);
    lines.push({ kind: "section", key: `s:${s}`, section: s, name: section.name });
    let run: number | undefined;
    section.rows.forEach((row, position) => {
      if (row.subgroup) {
        run = lines.length;
        lines.push({
          kind: "subgroup",
          key: `g:${s}:${position}`,
          section: s,
          run,
          name: row.subgroup,
        });
      }
      layout.lineOfItem.push(lines.length);
      lines.push({
        kind: "item",
        key: `${s}:${row.item.key}:${position}`,
        section: s,
        run,
        item: row.item,
        index: layout.items.length,
        position: position + 1,
        of: section.rows.length,
      });
      layout.items.push(row.item);
    });
  });
  return layout;
}

export function groupRows(items: Completion[]) {
  const sections: Section[] = [];
  for (const item of items) {
    const name = item.group ?? "Blocks";
    let section = sections.find((s) => s.name === name);
    if (!section) sections.push((section = { name, rows: [] }));
    const previous = section.rows[section.rows.length - 1]?.item.subgroup;
    const subgroup = item.subgroup && item.subgroup !== previous ? item.subgroup : undefined;
    section.rows.push({ item, ...(subgroup && { subgroup }) });
  }
  return sections;
}

// Recent picks come from every pick, not only the ones browsing lists.
export function suggestions(
  items: Completion[],
  every: Completion[],
  recency: readonly string[],
): Completion[] {
  const picked: Completion[] = [];
  const add = (item: Completion | undefined) => {
    if (item && !picked.some((p) => p.key === item.key)) picked.push({ ...item });
  };
  for (const item of items.filter((i) => i.tier === 0).slice(0, 3)) add(item);
  const byKey = new Map(every.map((i) => [i.key, i]));
  for (let i = recency.length - 1; i >= 0 && picked.length < 6; i--) add(byKey.get(recency[i]!));
  // Only worth a section when it narrows things down.
  return items.length > 12 ? picked : [];
}

export const DOCK = { row: 24, grow: 12, gap: 1, pad: 4, reach: 2.5, split: 12 };

/** Where row `i` starts at its plain size. Row `split` has a line and extra room above it. */
export const dockStart = (i: number, split = -1) =>
  DOCK.pad + i * (DOCK.row + DOCK.gap) + (split > 0 && i >= split ? DOCK.split : 0);

/**
 * How much each category row grows (0 to 1) with the pointer `at` px down the rail, which
 * shows `height` px of it. Only the strip of rows tracks the pointer, and growth fades in
 * over the end row, so entering from either end that row starts growing first.
 */
export function dockGrowth(count: number, at: number, height: number, split = -1) {
  const { row: H, pad, reach } = DOCK;
  const base = dockStart(count - 1, split) + H + pad;
  const strip = Math.min(base, height);
  if (count === 0 || at < 0 || at > strip) return null;
  const p = base > height ? (at / height) * base : at;
  const fade = Math.min(1, Math.min(at, strip - at) / (pad + H / 2));
  const growth: number[] = [];
  for (let i = 0; i < count; i++) {
    const start = dockStart(i, split);
    const near = Math.max(0, 1 - Math.abs(start + H / 2 - p) / (reach * H));
    growth.push(fade * near * near * (3 - 2 * near));
  }
  return { growth, p, base };
}

/** How far the rail scrolls to show row `at` at its plain size, moving as little as it can. */
export function railScroll(at: number, top: number, height: number, split = -1) {
  const { row, pad } = DOCK;
  const start = dockStart(at, split) - pad;
  return Math.min(start, Math.max(top, start + row + 2 * pad - height));
}

/** Whether the pointer moved, not only the page under it, which sends events from the same spot. */
export const pointerMoved = (
  last: { clientX: number; clientY: number } | null,
  now: { clientX: number; clientY: number },
) => !last || last.clientX !== now.clientX || last.clientY !== now.clientY;

export type RailMove = { to: number } | "enter" | "leave" | null;

/** What a key does on the category rail: arrows walk it, Right or Enter goes into the list. */
export function railKey(e: ListKeys, at: number, count: number): RailMove {
  if (count === 0) return null;
  const { key } = e;
  const move = listMove(e);
  if (move === "first") return { to: 0 };
  if (move === "last") return { to: count - 1 };
  if (move) return null;
  if (key === "ArrowDown") return { to: (at + 1) % count };
  if (key === "ArrowUp") return { to: (at - 1 + count) % count };
  if (key === "Home") return { to: 0 };
  if (key === "End") return { to: count - 1 };
  if (key === "ArrowRight" || key === "Enter" || key === " ") return "enter";
  if (key === "Tab") return "leave";
  return null;
}

/** Whether a press on a row has moved far enough to be a drag, not a click. */
export const pastDragRadius = (
  from: { clientX: number; clientY: number },
  to: { clientX: number; clientY: number },
  radius: number,
) => Math.hypot(to.clientX - from.clientX, to.clientY - from.clientY) > radius;
