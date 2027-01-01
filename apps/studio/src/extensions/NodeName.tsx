import { allNodes } from "../project/model.ts";
import { store, useStudio } from "../project/store.ts";
import { NodeIcon } from "../editor/scene/NodeIcon.tsx";

/** Code in a panel's text. When it names a node in the open project, it's a button that selects the node. */
export function NodeName({ children }: { children?: React.ReactNode }) {
  const name = typeof children === "string" ? children : "";
  const type = useStudio((s) => find(s.project, name)?.type);
  if (!type) return <code>{children}</code>;
  return (
    <button
      type="button"
      className="mx-px inline-flex max-w-full items-center gap-1 rounded border bg-muted px-1 align-baseline text-[0.95em] leading-normal font-medium outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
      onClick={() => {
        const node = find(store.state.project, name);
        if (node) store.select(node.id);
      }}
    >
      <NodeIcon type={type} className="size-3 shrink-0" />
      <span className="truncate">{name}</span>
    </button>
  );
}

function find(project: typeof store.state.project, name: string) {
  if (!/^[\p{L}_]/u.test(name)) return;
  for (const scene of project.scenes)
    for (const node of allNodes(scene.root)) if (node.name === name) return node;
}
