import { cn } from "@sprocket/ui/lib/utils";
import { type PropValue, type SceneNode } from "../../../project/model.ts";
import { type Shown } from "../drawPlan.ts";
import { Stage } from "./Stage.tsx";
import { useSize } from "./useSize.ts";

export function GameScreen({
  node,
  props: p,
  shown,
  selectedId,
  className,
  common,
  onPress,
}: {
  node: SceneNode;
  props: Record<string, PropValue>;
  shown: Shown[];
  selectedId?: string;
  className: string;
  common: object;
  onPress: (x: number, y: number) => void;
}) {
  const [ref, { width }] = useSize();
  const w = Math.max(1, Number(p.width));
  const h = Math.max(1, Number(p.height));
  const scale = width / w || 1;
  return (
    <div
      ref={ref}
      {...common}
      className={cn("relative w-full overflow-hidden rounded-lg", className)}
      style={{ aspectRatio: `${w} / ${h}` }}
    >
      <Stage
        parentId={node.id}
        width={w}
        height={h}
        scale={scale}
        background={String(p.background)}
        shown={shown}
        selectedId={selectedId}
        onPress={onPress}
        className="absolute top-0 left-0"
      />
    </div>
  );
}
