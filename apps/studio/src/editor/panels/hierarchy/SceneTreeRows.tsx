import { RiArrowRightSLine, RiFileCodeLine } from "@remixicon/react";
import { Button } from "@sprocket/ui/chrome/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@sprocket/ui/chrome/dropdown-menu";
import { cn } from "@sprocket/ui/lib/utils";
import { scriptsOf, type SceneNode } from "../../../project/model.ts";
import { copyOf } from "../../../project/spawned.ts";
import { store } from "../../../project/store.ts";
import { defaultsOf } from "../../../project/style.ts";
import { useSetting } from "../../../settings.ts";
import { NodeIcon } from "../../scene/NodeIcon.tsx";
import { openScript } from "../../shell/dock/dock.ts";
import { Hint, PointerHint } from "../../../ui/Hint.tsx";
import { MoreButton } from "./MoreButton.tsx";
import { PickableIcon } from "./PickableIcon.tsx";
import { RenameInput } from "./RenameInput.tsx";
import { TREE_ROW, type TreeRow } from "./treeRows.ts";
import { IndentGuides, InstanceMark } from "./TreeMarks.tsx";

function Chevron({ open, onToggle }: { open: boolean | undefined; onToggle: () => void }) {
  return (
    <span
      aria-hidden
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      className={cn("flex size-4 items-center justify-center", open === undefined && "invisible")}
    >
      <RiArrowRightSLine className={cn("size-3 transition-transform", open && "rotate-90")} />
    </span>
  );
}

const Tag = ({ children }: { children: string }) => (
  <span className="ml-auto shrink-0 rounded-sm bg-muted px-1 text-2xs">{children}</span>
);

/** A clone, which is shown and not edited. */
export function StandInRow({
  row,
  guides,
  onToggle,
  ...props
}: {
  row: TreeRow;
  guides?: readonly number[];
  onToggle: (key: string) => void;
} & Omit<React.ComponentProps<"div">, "onToggle">) {
  return (
    <div
      role="treeitem"
      aria-disabled
      aria-selected={false}
      aria-expanded={row.open}
      className={cn(TREE_ROW, "text-muted-fg")}
      {...props}
    >
      <IndentGuides levels={guides} step={14} pad={4} />
      <Chevron open={row.open} onToggle={() => onToggle(row.key)} />
      <NodeIcon type={row.node.type} />
      <span className="truncate">{row.node.name}</span>
      {(row.top || row.kind === "inner") && <Tag>clone</Tag>}
    </div>
  );
}

export function MadeRowContent({
  row: { node, open },
  guides,
  onToggle,
}: {
  row: TreeRow;
  guides?: readonly number[];
  onToggle: (key: string) => void;
}) {
  return (
    <>
      <IndentGuides levels={guides} step={14} pad={4} />
      <Chevron open={open} onToggle={() => onToggle(node.id)} />
      <PickableIcon node={node} />
      <span className="truncate">{node.name}</span>
      {copyOf(node.id) === node.id && <Tag>spawned</Tag>}
    </>
  );
}

export function NodeRowContent({
  node,
  guides,
  open,
  onToggle,
  renaming,
  onRenamed,
}: {
  node: SceneNode;
  guides?: readonly number[];
  open: boolean | undefined;
  onToggle: (id: string) => void;
  renaming: boolean;
  onRenamed: (name: string | null) => void;
}) {
  const { layer } = node.props;
  const layered = "layer" in defaultsOf(node.type);
  const showLayers = useSetting("explorer.showLayers");
  return (
    <>
      <IndentGuides levels={guides} step={14} pad={4} />
      <Chevron open={open} onToggle={() => onToggle(node.id)} />
      <PickableIcon node={node} />
      {renaming ? (
        <RenameInput id={node.id} value={node.name} onDone={onRenamed} />
      ) : (
        <PointerHint whenCut label={node.name}>
          <span className={cn("truncate", node.props.enabled === false && "opacity-50")}>
            {node.name}
          </span>
        </PointerHint>
      )}
      {node.instance && <InstanceMark sceneId={node.instance} />}
      {node.public && (
        <Hint label="Every script in the scene can use it">
          <span className="ml-1.5 shrink-0 text-[11px] text-muted-fg">public</span>
        </Hint>
      )}
      {typeof layer === "string" && layer && (showLayers || !layered) && (
        <Hint
          label={
            layered
              ? `Draws on ${layer}`
              : `${node.type} nodes can't be on a layer. Put it in a 2D node on ${layer}.`
          }
        >
          <span
            className={cn(
              // It gives up all of its room before the node's name gives up any.
              "ml-1.5 min-w-0 shrink-[9999] truncate text-[11px] text-muted-fg",
              !layered && "text-warning",
            )}
          >
            {layer}
          </span>
        </Hint>
      )}
      <span className="ml-auto flex shrink-0 items-center">
        <MoreButton />
        <ScriptsButton node={node} />
      </span>
    </>
  );
}

const SCRIPTS_BUTTON = "h-5 w-auto min-w-5 gap-0.5 px-0.5 text-muted-fg hover:text-fg";

/** Opens the node's script, or lists them when it has several. */
function ScriptsButton({ node }: { node: SceneNode }) {
  const count = node.scripts?.length ?? 0;
  if (!count) return null;
  if (count === 1)
    return (
      <Hint label="Open script">
        <Button
          size="icon-xs"
          variant="ghost"
          tabIndex={-1}
          aria-label="Open script"
          onClick={(e) => {
            e.stopPropagation();
            openScript(node.id);
          }}
          onDoubleClick={(e) => e.stopPropagation()}
          className={SCRIPTS_BUTTON}
        >
          <RiFileCodeLine className="size-3.5" />
        </Button>
      </Hint>
    );
  return (
    <DropdownMenu>
      <Hint label="Open script">
        <DropdownMenuTrigger
          render={
            <Button
              size="icon-xs"
              variant="ghost"
              tabIndex={-1}
              aria-label="Open script"
              onClick={(e) => e.stopPropagation()}
              onDoubleClick={(e) => e.stopPropagation()}
              className={SCRIPTS_BUTTON}
            />
          }
        >
          <RiFileCodeLine className="size-3.5" />
          <span className="text-2xs tabular-nums">{count}</span>
        </DropdownMenuTrigger>
      </Hint>
      <DropdownMenuContent align="end" className="min-w-40">
        {scriptsOf(store.state.project, node).map((script) => (
          <DropdownMenuItem key={script.id} onClick={() => openScript(script.id)}>
            <RiFileCodeLine /> {script.name}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
