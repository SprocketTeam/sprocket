import { RiLinkM } from "@remixicon/react";
import { projectSceneWord } from "../../../project/appProject.ts";
import { useStudio } from "../../../project/store.ts";
import { Hint } from "../../../ui/Hint.tsx";

export function InstanceMark({ sceneId }: { sceneId: string }) {
  const name = useStudio((s) => s.project.scenes.find((x) => x.id === sceneId)?.name);
  const word = useStudio((s) => projectSceneWord(s.project));
  return (
    <Hint label={name ? `Placed from ${name}` : `Its ${word} is gone`}>
      <RiLinkM className="ml-1 size-3 shrink-0 text-info" aria-label={`Placed ${word}`} />
    </Hint>
  );
}

/** The row's vertical lines, each centered under the chevron of the row it comes down from; the row must be `relative`. */
export function IndentGuides({
  levels = [],
  step,
  pad,
}: {
  levels?: readonly number[];
  step: number;
  pad: number;
}) {
  return levels.map((level) => (
    <span
      key={level}
      aria-hidden
      className="pointer-events-none absolute inset-y-0 w-px bg-border"
      style={{ left: pad + level * step + 8 }}
    />
  ));
}
