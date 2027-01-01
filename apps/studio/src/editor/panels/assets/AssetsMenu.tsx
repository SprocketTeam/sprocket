import {
  ContextMenuCheckboxItem,
  ContextMenuContent,
  ContextMenuRadioGroup,
  ContextMenuRadioItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
} from "@sprocket/ui/chrome/context-menu";
import { kindOf } from "../../../project/folders.ts";
import { store } from "../../../project/store.ts";
import { setSetting, useSetting } from "../../../settings.ts";
import { ClipboardItems, NewItems, ProjectSettingsItem } from "../hierarchy/FilesMenuParts.tsx";
import type { Sort, View } from "./preferences.ts";

/** Right-click on empty space in Assets, like a file browser's. */
export function AssetsMenu({
  inBackpack,
  current,
  view,
  changeView,
  sort,
  changeSort,
  chosen,
  onAdded,
  onPasted,
}: {
  inBackpack: boolean;
  current: string | undefined;
  view: View;
  changeView: (view: View) => void;
  sort: Sort;
  changeSort: (sort: Sort) => void;
  chosen: string[];
  onAdded: (id: string) => void;
  onPasted: (ids: string[]) => void;
}) {
  const showBackpack = useSetting("files.showBackpack");
  const items = inBackpack ? [] : chosen.filter((id) => kindOf(store.state.project, id));
  return (
    <ContextMenuContent className="min-w-52">
      <NewItems folder={current} onAdded={onAdded} inBackpack={inBackpack} />
      <ContextMenuSeparator />
      <ClipboardItems
        count={items.length}
        noCut={!items.length}
        noCopy={!items.length}
        onCut={() => store.cutFiles(items)}
        onCopy={() => store.copyFiles(items)}
        onPaste={() => onPasted(inBackpack ? [] : store.pasteFiles(current))}
      />
      <ContextMenuSeparator />
      <ContextMenuSub>
        <ContextMenuSubTrigger>View</ContextMenuSubTrigger>
        <ContextMenuSubContent className="min-w-32">
          <ContextMenuRadioGroup
            value={view}
            onValueChange={(value) => {
              if (value === "grid" || value === "list") changeView(value);
            }}
          >
            <ContextMenuRadioItem value="grid">Grid</ContextMenuRadioItem>
            <ContextMenuRadioItem value="list">List</ContextMenuRadioItem>
          </ContextMenuRadioGroup>
          <ContextMenuSeparator />
          <ContextMenuCheckboxItem
            checked={showBackpack}
            onCheckedChange={(on) => setSetting("files.showBackpack", on)}
          >
            Backpack
          </ContextMenuCheckboxItem>
        </ContextMenuSubContent>
      </ContextMenuSub>
      <ContextMenuSub>
        <ContextMenuSubTrigger>Sort By</ContextMenuSubTrigger>
        <ContextMenuSubContent className="min-w-32">
          <ContextMenuRadioGroup
            value={sort}
            onValueChange={(value) => {
              if (value === "name" || value === "kind") changeSort(value);
            }}
          >
            <ContextMenuRadioItem value="name">Name</ContextMenuRadioItem>
            <ContextMenuRadioItem value="kind">Kind</ContextMenuRadioItem>
          </ContextMenuRadioGroup>
        </ContextMenuSubContent>
      </ContextMenuSub>
      <ContextMenuSeparator />
      <ProjectSettingsItem />
    </ContextMenuContent>
  );
}
