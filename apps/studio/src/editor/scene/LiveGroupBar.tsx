import { Button } from "@sprocket/ui/chrome/button";
import { useStudio } from "../../project/store.ts";
import { Hint } from "../../ui/Hint.tsx";
import { leaveLiveGroup, liveSubscene, useLiveGroup } from "./liveGroup.ts";

/** Says which running subscene takes the presses in the Scene view, and stops it. */
export function LiveGroupBar() {
  const id = useLiveGroup();
  const name = useStudio((s) => (id ? liveSubscene(s, id) : ""));
  if (!id) return null;
  return (
    <div
      role="status"
      className="absolute top-2 left-1/2 z-20 flex max-w-[90%] -translate-x-1/2 items-center gap-2 rounded-md bg-popover py-0.5 pr-0.5 pl-2 text-xs shadow-md ring-1 ring-fg/10"
    >
      <span className="truncate">Using {name}</span>
      <Hint label="Done (Esc)">
        <Button variant="ghost" size="sm" onClick={leaveLiveGroup}>
          Done
        </Button>
      </Hint>
    </div>
  );
}
