export const MAX_CLOSED = 20;

export interface ClosedTab {
  id: string;
  component: string;
  tabComponent?: string;
  params?: Record<string, unknown>;
  title: string;
  area: "main" | "bottom" | "right";
  groupId: string;
  index: number;
}

/** Newest first, one entry per tab, at most `max`. */
export function pushClosed(list: ClosedTab[], entry: ClosedTab, max = MAX_CLOSED): ClosedTab[] {
  return [entry, ...list.filter((e) => e.id !== entry.id)].slice(0, max);
}

export function dropClosed(list: ClosedTab[], id: string): ClosedTab[] {
  return list.filter((e) => e.id !== id);
}
