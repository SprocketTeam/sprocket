import { RiArrowLeftSLine, RiArrowRightSLine } from "@remixicon/react";
import { Button } from "@sprocket/ui/chrome/button";
import type { SceneNode } from "../../../project/model.ts";
import { NodeIcon } from "../../scene/NodeIcon.tsx";

/** Goes through the picked nodes one by one, or back to all of them at once. */
export function PickedSteps({
  nodes,
  shown,
  onShow,
}: {
  nodes: SceneNode[];
  /** The node that shows alone, or null for all of them. */
  shown: string | null;
  onShow: (id: string | null) => void;
}) {
  const stops = [null, ...nodes.map((n) => n.id)];
  const at = Math.max(0, stops.indexOf(shown));
  const step = (by: number) => onShow(stops[(at + by + stops.length) % stops.length]!);
  const node = nodes[at - 1];
  return (
    <div
      role="group"
      aria-label="Selected nodes"
      className="flex shrink-0 items-center gap-1 border-b px-2 py-1 text-xs"
    >
      <Button size="icon-xs" variant="ghost" tooltip="Previous Node" onClick={() => step(-1)}>
        <RiArrowLeftSLine />
      </Button>
      <span aria-live="polite" className="flex min-w-0 flex-1 items-center justify-center gap-1.5">
        {node ? (
          <>
            <NodeIcon type={node.type} />
            <span className="truncate">{node.name}</span>
            <span className="shrink-0 text-muted-fg tabular-nums">
              {at} of {nodes.length}
            </span>
          </>
        ) : (
          "All Selected Nodes"
        )}
      </span>
      <Button size="icon-xs" variant="ghost" tooltip="Next Node" onClick={() => step(1)}>
        <RiArrowRightSLine />
      </Button>
    </div>
  );
}
