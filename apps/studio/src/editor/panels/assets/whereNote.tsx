import { cn } from "@sprocket/ui/lib/utils";
import { placeOf } from "../../../project/folders.ts";
import type { AssetsContext } from "./assetsContext.ts";
import { pathOf } from "./places.ts";

// Where a search result lives, dimmed beside its name.
export function whereNote(
  { project, searching, grid }: Pick<AssetsContext, "project" | "searching" | "grid">,
  folder: string | undefined,
) {
  const path = searching ? pathOf(project, placeOf(project, folder)) : "";
  if (!path) return null;
  return (
    <span
      className={cn(
        "truncate text-2xs text-muted-fg",
        grid ? "w-full text-center" : "ml-auto min-w-0",
      )}
    >
      {path}
    </span>
  );
}
