/** A node under the pointer; a list of them runs top first, with the invisible ones last. */
export interface Hit {
  id: string;
  /** Drawn with opacity 0: only takes a press when it's selected or with Option. */
  hidden?: boolean;
  /** A layout with nothing of its own to see: it gives way to what shows through it. */
  clear?: boolean;
  /** Whether another node in the list is inside it. */
  holds?: (id: string) => boolean;
}

/** What a plain click selects: the top node you can see, else a see-through layout, else the
 * selected node when it's an invisible one. */
export function topPick<H extends Hit>(stack: H[], selectedId: string): H | undefined {
  const shown = stack.filter((h) => !h.hidden);
  // On a card, the row under the pointer still wins over the card it's in.
  const seen = shown.find(
    (h, i) => !h.clear || !shown.slice(i + 1).some((o) => !o.clear && !o.holds?.(h.id)),
  );
  return seen ?? stack.find((h) => h.id === selectedId);
}

/** What an Option-click selects: one below the selected node, or the second node down when the
 * selection isn't here; past the bottom it starts from the top. */
export function nextBelow<H extends Hit>(stack: H[], selectedId: string): H | undefined {
  if (!stack.length) return undefined;
  const at = stack.findIndex((h) => h.id === selectedId);
  return stack[(Math.max(at, 0) + 1) % stack.length];
}
