import { locateNode, nameProblem } from "../../../project/model.ts";
import { store } from "../../../project/store.ts";
import { InlineRename } from "../../../ui/InlineRename.tsx";

export function RenameInput({
  id,
  value,
  onDone,
}: {
  id: string;
  value: string;
  onDone: (name: string | null) => void;
}) {
  return (
    <InlineRename
      value={value}
      aria-label="Node name"
      problem={(n) => nameProblem(locateNode(store.state.project, id)?.scene.root ?? null, id, n)}
      onCommit={onDone}
      onCancel={() => onDone(null)}
    />
  );
}
