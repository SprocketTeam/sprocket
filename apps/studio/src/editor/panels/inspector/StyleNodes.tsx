import { hintFor } from "@sprocket/ui/lib/hint-for";
import { RiAddLine, RiCloseLine } from "@remixicon/react";
import { Button } from "@sprocket/ui/chrome/button";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
} from "@sprocket/ui/chrome/combobox";
import { cn } from "@sprocket/ui/lib/utils";
import { useState } from "react";
import { NODE_DRAG_TYPE } from "../../../project/backpackNodes.ts";
import { locateNode, type StyleFile } from "../../../project/model.ts";
import { store, useStudio } from "../../../project/store.ts";
import { prefabWithStyle, styledNodes, unstyledNodes } from "../../../project/styles.ts";
import { Hint } from "../../../ui/Hint.tsx";
import { NodeIcon } from "../../scene/NodeIcon.tsx";
import { notify } from "../../shell/notifications.ts";

function dropNode(styleId: string, nodeId: string) {
  const { project } = store.state;
  const node = locateNode(project, nodeId)?.node;
  if (!node || node.styles?.includes(styleId)) return;
  if (unstyledNodes(project, styleId).some((u) => u.node.id === nodeId))
    store.attachStyle(nodeId, styleId);
  else notify({ title: `${node.type} nodes can't have styles`, kind: "warning" });
}

/** The nodes a style is added to: click one to select it, or drop one in from the Scene tree. */
export function StyleNodes({ style }: { style: StyleFile }) {
  const project = useStudio((s) => s.project);
  const [over, setOver] = useState(false);
  const used = styledNodes(project, style.id);
  const free = new Map(unstyledNodes(project, style.id).map((u) => [u.node.id, u]));
  return (
    <div
      className={cn(
        "flex min-w-0 flex-1 flex-wrap items-center gap-1 rounded-md",
        over && "ring-2 ring-primary",
      )}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes(NODE_DRAG_TYPE)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        setOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(e) => {
        setOver(false);
        const id = e.dataTransfer.getData(NODE_DRAG_TYPE);
        if (!id) return;
        e.preventDefault();
        dropNode(style.id, id);
      }}
    >
      {used.map(({ scene, node }) => {
        const prefab = prefabWithStyle(project, node, style.id);
        return (
          <span
            key={node.id}
            className="inline-flex h-6 max-w-full items-center rounded-md bg-muted text-xs"
          >
            <Hint label={`${node.name} in ${scene.name}`} side="top">
              <button
                type="button"
                onClick={() => store.select(node.id)}
                className="flex h-full min-w-0 items-center gap-1 rounded-l-md pr-0.5 pl-1.5 hover:bg-accent"
              >
                <NodeIcon type={node.type} className="size-3" />
                <span className="truncate">{node.name}</span>
              </button>
            </Hint>
            <button
              type="button"
              aria-label={`Remove ${node.name}`}
              disabled={!!prefab}
              {...hintFor(prefab && `${prefab.name} has this style. Remove it there.`)}
              onClick={() => store.detachStyle(node.id, style.id)}
              className="flex h-full items-center rounded-r-md px-1 text-muted-fg enabled:hover:bg-accent enabled:hover:text-fg disabled:opacity-50"
            >
              <RiCloseLine className="size-3" />
            </button>
          </span>
        );
      })}
      <Combobox<string>
        items={[...free.keys()]}
        value={null}
        itemToLabel={(id) => {
          const found = free.get(id);
          return found ? `${found.node.name} ${found.node.type} ${found.scene.name}` : "";
        }}
        onValueChange={(id) => id && store.attachStyle(id, style.id)}
        autoHighlight
      >
        <ComboboxTrigger
          chevron={false}
          render={
            <Button
              variant="ghost"
              size={used.length ? "icon-xs" : "xs"}
              className="text-muted-fg"
              aria-label="Add Node"
            />
          }
        >
          <RiAddLine /> {used.length ? "" : "Node"}
        </ComboboxTrigger>
        <ComboboxContent className="w-60">
          <ComboboxInput showTrigger={false} placeholder="Search nodes…" className="text-xs" />
          <ComboboxEmpty>No matches</ComboboxEmpty>
          <ComboboxList>
            {(id: string) => {
              const found = free.get(id);
              return (
                found && (
                  <ComboboxItem key={id} value={id} className="items-center gap-2 text-xs">
                    <NodeIcon type={found.node.type} className="size-3.5" />
                    <span className="min-w-0 flex-1 truncate">{found.node.name}</span>
                    <span className="truncate text-2xs text-muted-fg">{found.scene.name}</span>
                  </ComboboxItem>
                )
              );
            }}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </div>
  );
}
