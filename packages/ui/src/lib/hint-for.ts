/**
 * Gives an element a hint that `SharedHint` shows, in place of a native `title`. For a control that
 * can turn disabled while it has focus: a `Hint` around it would mount it again and lose that.
 */
export function hintFor(text: string | undefined, whenCut = false) {
  if (!text) return {};
  // Cut-off text is its own name already.
  if (whenCut) return { "data-hint": text, "data-hint-cut": "" };
  return { "data-hint": text, "aria-description": text };
}
