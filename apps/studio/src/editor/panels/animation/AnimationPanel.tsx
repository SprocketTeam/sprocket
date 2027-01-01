import { RiAddLine, RiDeleteBinLine, RiMoreLine } from "@remixicon/react";
import { useState } from "react";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@sprocket/ui/chrome/dropdown-menu";
import { Empty, EmptyDescription } from "@sprocket/ui/chrome/empty";
import { Toolbar, ToolbarButton } from "@sprocket/ui/chrome/toolbar";
import { ValueInput } from "@sprocket/ui/value-input";
import {
  createNode,
  findParent,
  locateNode,
  uniqueName,
  type SceneNode,
} from "../../../project/model.ts";
import { store, useStudio } from "../../../project/store.ts";
import { ConfirmDialog } from "../../../ui/ConfirmDialog.tsx";
import { Hint } from "../../../ui/Hint.tsx";
import { Timeline } from "./Timeline.tsx";

/** The Sprite the panel edits: the selected one, or the one the selected Animation is in. */
function spriteOf(selectedId: string) {
  const found = locateNode(store.state.project, selectedId);
  if (!found) return undefined;
  if (found.node.type === "Sprite") return { sprite: found.node.id, animation: undefined };
  if (found.node.type === "Animation") {
    const parent = findParent(found.scene.root, found.node.id);
    if (parent?.type === "Sprite") return { sprite: parent.id, animation: found.node.name };
  }
  return undefined;
}

export function AnimationPanel() {
  const selectedId = useStudio((s) => s.selectedId);
  const [pinned, setPinned] = useState(() => spriteOf(selectedId));
  const [lastSelected, setLastSelected] = useState(selectedId);
  if (lastSelected !== selectedId) {
    setLastSelected(selectedId);
    const next = spriteOf(selectedId);
    if (next) setPinned(next);
  }
  const sprite = useStudio((s) =>
    pinned ? locateNode(s.project, pinned.sprite)?.node : undefined,
  );
  if (!sprite || sprite.type !== "Sprite")
    return (
      <Empty className="size-full">
        <EmptyDescription>Select a Sprite to edit its animation.</EmptyDescription>
      </Empty>
    );
  return <SpriteAnimations key={sprite.id} sprite={sprite} wanted={pinned?.animation} />;
}

function SpriteAnimations({ sprite, wanted }: { sprite: SceneNode; wanted?: string }) {
  const animations = sprite.children.filter((c) => c.type === "Animation");
  const [chosen, setChosen] = useState<string>(
    () => wanted ?? (String(sprite.props.animation ?? "") || animations[0]?.name || ""),
  );
  const [lastWanted, setLastWanted] = useState(wanted);
  if (lastWanted !== wanted) {
    setLastWanted(wanted);
    if (wanted) setChosen(wanted);
  }
  const animation = animations.find((a) => a.name === chosen) ?? animations[0];
  const [deleting, setDeleting] = useState(false);

  const addAnimation = () => {
    const scene = locateNode(store.state.project, sprite.id)?.scene;
    const name = uniqueName(scene?.root ?? null, animations.length ? "animation" : "idle");
    const id = store.insertNode(createNode("Animation", name), sprite.id);
    store.select(sprite.id);
    if (id) setChosen(name);
  };

  const lead = (
    <>
      <span className="hidden max-w-32 truncate font-medium @2xl:block">{sprite.name}</span>
      <div className="w-32 shrink-0 @2xl:w-40">
        <ValueInput
          aria-label="Animation"
          placeholder="No animations"
          value={animation?.name ?? ""}
          disabled={!animations.length}
          options={animations.map((a) => a.name)}
          onCommit={setChosen}
          inputClassName="font-sans"
        />
      </div>
      <Hint label="New Animation">
        <ToolbarButton
          size="icon-sm"
          variant="ghost"
          aria-label="New Animation"
          onClick={addAnimation}
        >
          <RiAddLine />
        </ToolbarButton>
      </Hint>
      {animation && (
        <DropdownMenu>
          <Hint label="Animation Options">
            <ToolbarButton
              render={<DropdownMenuTrigger />}
              size="icon-sm"
              variant="ghost"
              aria-label="Animation Options"
            >
              <RiMoreLine />
            </ToolbarButton>
          </Hint>
          <DropdownMenuContent align="start">
            <DropdownMenuCheckboxItem
              checked={String(sprite.props.animation ?? "") === animation.name}
              onCheckedChange={(on) =>
                store.setProp(sprite.id, "animation", on ? animation.name : "")
              }
            >
              Play on Start
            </DropdownMenuCheckboxItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={() => setDeleting(true)}>
              <RiDeleteBinLine /> Delete…
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </>
  );

  if (!animation)
    return (
      <div className="@container flex size-full min-h-0 flex-col text-xs">
        <Toolbar aria-label="Animation" className="h-9 shrink-0 gap-1.5 border-b px-2">
          {lead}
        </Toolbar>
        <Empty className="flex-1">
          <EmptyDescription>{sprite.name} has no animations.</EmptyDescription>
        </Empty>
      </div>
    );
  return (
    <>
      <Timeline key={animation.id} sprite={sprite} animation={animation} lead={lead} />
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={`Delete ${animation.name}?`}
        description="Its frames, layers, and events are deleted too."
        action="Delete"
        onConfirm={() => store.deleteNode(animation.id)}
      />
    </>
  );
}
