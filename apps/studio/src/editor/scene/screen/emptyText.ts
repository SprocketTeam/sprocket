import { cn } from "@sprocket/ui/lib/utils";
import type { PropValue } from "../../../project/model.ts";

/** Whether empty lines at the end of a text take room, and the dashed box that shows an empty one in the editor. */
export function emptyText(
  p: Record<string, PropValue>,
  { editing, typing, inGame = false }: { editing: boolean; typing: boolean; inGame?: boolean },
) {
  const text = String(p.text ?? "");
  const empty = text === "";
  return cn(
    (p.reserve === true || typing) && "min-h-[1lh] empty:before:inline-block",
    // Browsers leave out a last line with nothing on it, so something invisible goes there (controls.css).
    p.reserve === true && !typing && text.endsWith("\n") && "game-last-line",
    // Placed over the text, so it takes no room there either.
    editing &&
      empty &&
      !typing &&
      "after:absolute after:top-1/2 after:left-0 after:outline-1 after:-translate-y-1/2 after:outline-info after:outline-dashed",
    editing &&
      empty &&
      !typing &&
      (inGame
        ? "after:left-1/2 after:size-[1lh] after:-translate-x-1/2"
        : "relative overflow-visible! after:h-full after:min-h-[calc(8px*var(--unzoom,1))] after:w-full after:min-w-[calc(32px*var(--unzoom,1))]"),
  );
}
