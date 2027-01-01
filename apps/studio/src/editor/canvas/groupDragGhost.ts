import type { DockviewGroupPanel, IGroupDragGhostRenderer } from "dockview-react";
import { badgeVariants } from "@sprocket/ui/chrome/badge";

// Plain DOM: the browser snapshots the ghost the moment the drag starts, before React could render.
export function groupDragGhost(_group: DockviewGroupPanel): IGroupDragGhostRenderer {
  const element = document.createElement("span");
  element.className = badgeVariants({ variant: "secondary" });
  return {
    element,
    init({ group }) {
      const active = group.activePanel ?? group.panels[0];
      const extra = group.panels.length - 1;
      element.textContent = `${active?.title ?? active?.id ?? ""}${extra > 0 ? ` +${extra}` : ""}`;
    },
  };
}
