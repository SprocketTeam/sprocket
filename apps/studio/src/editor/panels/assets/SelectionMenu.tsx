import { RiDeleteBinLine } from "@remixicon/react";
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
} from "@sprocket/ui/chrome/context-menu";
import { kindOf } from "../../../project/folders.ts";
import { store } from "../../../project/store.ts";
import { MoveToFolder } from "../fileParts.tsx";
import { ClipboardItems } from "../hierarchy/FilesMenuParts.tsx";
import type { Project } from "../../../project/model.ts";
import { deletable, itemName, sharedPlace } from "./manyItems.ts";

/** The right-click menu when several items are selected: it acts on all of them. */
export function SelectionMenu({
  project,
  ids,
  inBackpack,
  onPaste,
  onDelete,
}: {
  project: Project;
  ids: string[];
  inBackpack: boolean;
  onPaste: () => void;
  onDelete: () => void;
}) {
  const movable = inBackpack ? [] : ids.filter((id) => kindOf(project, id));
  const items = movable.map((id) => ({ id, name: itemName(project, id) }));
  const count = deletable(project, ids, inBackpack).length;
  const shared = sharedPlace(project, movable);
  return (
    <ContextMenuContent className="min-w-52">
      {items.length > 0 && (
        <>
          <ClipboardItems
            count={items.length}
            onCut={() => store.cutFiles(movable)}
            onCopy={() => store.copyFiles(movable)}
            onPaste={onPaste}
          />
          <MoveToFolder
            id={items[0]!.id}
            name={items[0]!.name}
            items={items}
            current={shared === null ? "" : shared}
          />
          <ContextMenuSeparator />
        </>
      )}
      <ContextMenuItem
        variant="destructive"
        disabledWhy={!count ? "None of these can be deleted" : undefined}
        onClick={onDelete}
      >
        <RiDeleteBinLine /> Delete {count} Items…
        <ContextMenuShortcut>Delete</ContextMenuShortcut>
      </ContextMenuItem>
    </ContextMenuContent>
  );
}
