import { RiCursorLine } from "@remixicon/react";
import { Button } from "@sprocket/ui/chrome/button";
import { cn } from "@sprocket/ui/lib/utils";
import type { SceneNode } from "../../../project/model.ts";
import { Hint } from "../../../ui/Hint.tsx";
import { changePickable } from "../../scene/changeProps.ts";
import { NodeIcon } from "../../scene/NodeIcon.tsx";

const SLASH = "absolute top-1/2 left-1/2 h-px w-4 -translate-1/2 rotate-45 bg-current";

/** A node's icon. Over its row, a `group`, it's the button that lets clicks in the Scene view through the node. */
export function PickableIcon({ node }: { node: SceneNode }) {
  const label = node.unpickable ? "Make pickable" : "Make unpickable";
  return (
    <span className="relative flex size-3.5 shrink-0 items-center justify-center">
      <span
        className={cn(
          "relative flex group-hover:invisible",
          node.unpickable && "text-muted-fg *:first:opacity-50",
        )}
      >
        <NodeIcon type={node.type} />
        {node.unpickable && <span className={SLASH} />}
      </span>
      <Hint label={label}>
        <Button
          size="icon-xs"
          variant="ghost"
          tabIndex={-1}
          aria-label={label}
          aria-pressed={!!node.unpickable}
          onClick={(e) => {
            e.stopPropagation();
            changePickable(node.id, !!node.unpickable);
          }}
          onDoubleClick={(e) => e.stopPropagation()}
          className="invisible absolute -inset-0.5 size-auto text-muted-fg group-hover:visible hover:text-fg"
        >
          <RiCursorLine className="size-3.5" />
          {node.unpickable && <span className={SLASH} />}
        </Button>
      </Hint>
    </span>
  );
}
