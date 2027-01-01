import { spotlight } from "@sprocket/ui/lib/spotlight";
import { findFolder } from "../../../project/folders.ts";
import type { Folder, Project } from "../../../project/model.ts";

/** The folders a file is in, outermost first; a scene it sits in ends the chain, as in its path. */
export function folderChain(project: Project, id: string | undefined) {
  const chain: Folder[] = [];
  for (let f = findFolder(project, id); f && !chain.includes(f); f = findFolder(project, f.parent))
    chain.unshift(f);
  return chain;
}

/** Moves the keyboard to a node's row, once whatever was open has closed and given focus back. */
export function focusNodeRow(id: string) {
  setTimeout(() => {
    const row = document.querySelector<HTMLElement>(
      `[role="treeitem"][data-id="${CSS.escape(id)}"]`,
    );
    row?.focus({ preventScroll: true });
    spotlight(row);
  });
}

/** The key of the row an event is on, in a RowList. */
export const rowAt = (target: EventTarget | null) =>
  (target instanceof Element && target.closest<HTMLElement>("[data-key]")?.dataset.key) || null;
