import { ASSETS_DRAG_TYPE } from "../../../project/assets.ts";
import { ITEM_DRAG_TYPE, type Drop } from "../../../project/folders.ts";
import { NODE_DRAG_TYPE, saveNodeToBackpack } from "../../../project/backpackNodes.ts";
import { store } from "../../../project/store.ts";
import { uploadImages } from "../../projects/images.ts";
import { canDropAll, moveItems } from "./manyItems.ts";
import { BACKPACK } from "./places.ts";
import { hasFiles, takeFiles } from "./useFileDrop.ts";
import { carryProps } from "../../../ui/carryProps.ts";
import type { CarryData } from "@sprocket/ui/lib/carry";
import { dropAt, lifted, type DropAt } from "./assetPicks.ts";

// What's being dragged inside the panel (the selection, when the item is in it); a drag's data
// can't be read until the drop.
let dragging: { ids: string[] } | null = null;

// Moved once the drag has ended: unmounting the dragged row during the drop loses its dragend.
function moveAfterDrag(item: { ids: string[] }, drop: Drop) {
  dragging = null;
  setTimeout(() => moveItems(item.ids, drop));
}

const fits = (drop: Drop) => !!dragging && canDropAll(store.state.project, dragging.ids, drop);

const setDropAt = (next: (prev: DropAt) => DropAt) => {
  const now = next(dropAt.get());
  if (now !== dropAt.get()) dropAt.set(now);
};

export type AssetDnd = ReturnType<typeof assetDnd>;

export function assetDnd({
  grid,
  byKind,
  current,
  inBackpack,
  endFileDrop,
  group,
}: {
  grid: boolean;
  byKind: boolean;
  current: string | undefined;
  inBackpack: boolean;
  endFileDrop: () => void;
  group: (id: string) => string[];
}) {
  const draggedRoots = () =>
    store.state.project.scenes.flatMap((s) =>
      s.root && dragging?.ids.includes(s.id) ? [s.root.id] : [],
    );

  // The Backpack keeps copies of scenes and Scene tree nodes for every project.
  const accepts = (e: React.DragEvent) =>
    e.dataTransfer.types.includes(NODE_DRAG_TYPE) || draggedRoots().length > 0;

  const putIn = (e: React.DragEvent) => {
    const node = e.dataTransfer.getData(NODE_DRAG_TYPE);
    const ids = node ? [node] : draggedRoots();
    dragging = null;
    setTimeout(() => ids.forEach((id) => void saveNodeToBackpack(id)));
  };

  const packDrop = (key: string) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!accepts(e)) return;
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = "copy";
      mark(key);
    },
    onDragLeave: leave(key),
    onDrop: (e: React.DragEvent) => {
      if (!accepts(e)) return;
      e.preventDefault();
      e.stopPropagation();
      dropAt.set(null);
      putIn(e);
    },
  });

  // Drag and drop inside the panel: onto a folder puts it inside, onto an item of the same kind
  // puts it before or after that item (in that item's folder), anywhere else this folder.
  const dragProps = (
    id: string,
    disabled: boolean,
    extra?: (data: Pick<CarryData, "setData">) => void,
  ) =>
    carryProps({
      disabled,
      count: () => group(id).length,
      fill: (data) => {
        const ids = group(id);
        dragging = { ids };
        data.effectAllowed = "copyMove";
        data.setData(ITEM_DRAG_TYPE, id);
        data.setData(ASSETS_DRAG_TYPE, JSON.stringify(ids));
        extra?.(data);
      },
      onStart: () => dragging && lifted.set(dragging.ids),
      onEnd: () => {
        dragging = null;
        dropAt.set(null);
        lifted.set([]);
      },
    });

  const leave =
    (...marks: (string | undefined)[]) =>
    (e: React.DragEvent) => {
      if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) return;
      setDropAt((prev) => (prev && marks.includes(prev.id) ? null : prev));
    };

  const mark = (id: string) =>
    setDropAt((prev) => (prev?.id === id && prev.side === "into" ? prev : { id, side: "into" }));

  /** `into` is "items" for a scene: files and assets go in it, scenes and folders beside it. */
  const dropProps = (target: string, folder: string | undefined, into: boolean | "items") => {
    const goesIn = () => (into === "items" ? fits({ folder: target }) : into);
    const dropFor = (e: React.DragEvent): Drop => {
      if (goesIn()) return { folder: target };
      // Sorted by name, an item's place is its name, so a drop onto it only picks its folder.
      if (!byKind || (dragging?.ids.length ?? 0) > 1) return { folder };
      const box = e.currentTarget.getBoundingClientRect();
      const after = grid
        ? e.clientX > box.left + box.width / 2
        : e.clientY > box.top + box.height / 2;
      return { folder, beside: { id: target, after } };
    };
    const markFor = (drop: Drop): DropAt => {
      if (goesIn()) return { id: target, side: "into" };
      if (!drop.beside) return null;
      return { id: target, side: drop.beside.after ? "after" : "before" };
    };
    return {
      onDragOver: (e: React.DragEvent) => {
        if (into === true && hasFiles(e)) {
          e.preventDefault();
          e.stopPropagation();
          takeFiles(e);
          e.dataTransfer.dropEffect = "copy";
          mark(target);
          return;
        }
        if (!dragging) return;
        const drop = dropFor(e);
        e.stopPropagation();
        if (!fits(drop)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        const at = markFor(drop);
        setDropAt((prev) => (prev?.id === at?.id && prev?.side === at?.side ? prev : at));
      },
      onDragLeave: leave(target),
      onDrop: (e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        dropAt.set(null);
        if (into === true && hasFiles(e)) {
          takeFiles(e);
          endFileDrop();
          void uploadImages([...e.dataTransfer.files], target);
          return;
        }
        if (!dragging) return;
        const drop = dropFor(e);
        if (fits(drop)) moveAfterDrag(dragging, drop);
      },
    };
  };

  // A breadcrumb moves an item there; the Backpack keeps a copy.
  const placeDrop = (key: string, folder: string | undefined) => {
    if (folder === BACKPACK) return packDrop(key);
    return {
      onDragOver: (e: React.DragEvent) => {
        if (!dragging) return;
        e.stopPropagation();
        if (!fits({ folder })) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        mark(key);
      },
      onDragLeave: leave(key),
      onDrop: (e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        dropAt.set(null);
        if (dragging && fits({ folder })) moveAfterDrag(dragging, { folder });
      },
    };
  };

  // Dropping on the list outside any item moves into this folder.
  const rootDrop = {
    onDragOver: (e: React.DragEvent) => {
      if (inBackpack) return;
      if (!fits({ folder: current })) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      dropAt.set(null);
    },
    onDrop: (e: React.DragEvent) => {
      if (!dragging || inBackpack || !fits({ folder: current })) return;
      e.preventDefault();
      e.stopPropagation();
      moveAfterDrag(dragging, { folder: current });
    },
  };

  return { packDrop, dragProps, dropProps, placeDrop, rootDrop };
}
