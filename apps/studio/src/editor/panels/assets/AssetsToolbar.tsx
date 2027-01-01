import {
  RiLayoutGridLine,
  RiListUnordered,
  RiSearchLine,
  RiEyeLine,
  RiSettingsLine,
} from "@remixicon/react";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@sprocket/ui/chrome/dropdown-menu";
import { InputGroup, InputGroupAddon } from "@sprocket/ui/chrome/input-group";
import { Toolbar, ToolbarButton, ToolbarInput } from "@sprocket/ui/chrome/toolbar";
import { store, type StudioState } from "../../../project/store.ts";
import { setSetting, useSetting } from "../../../settings.ts";
import { Hint } from "../../../ui/Hint.tsx";
import type { ScriptKind } from "../../../project/model.ts";
import { NewMenu } from "../../scene/SceneMenu.tsx";
import { renameNew } from "../hierarchy/filesModel.ts";
import type { Project } from "../../../project/model.ts";
import { AssetsBreadcrumb } from "./AssetsBreadcrumb.tsx";
import type { Sort, View } from "./preferences.ts";
import type { AssetDnd } from "./assetDnd.ts";

export function AssetsToolbar({
  filter,
  setFilter,
  grid,
  changeView,
  sort,
  changeSort,
  inBackpack,
  current,
  newFile,
  newFolder,
  onSceneAdded,
  inspecting,
  project,
  go,
  dnd,
}: {
  filter: string;
  setFilter: (filter: string) => void;
  grid: boolean;
  changeView: (view: View) => void;
  sort: Sort;
  changeSort: (sort: Sort) => void;
  inBackpack: boolean;
  current: string | undefined;
  newFile: (kind?: ScriptKind) => void;
  newFolder: (parent?: string) => void;
  onSceneAdded: (id: string) => void;
  inspecting: StudioState["inspecting"];
  project: Project;
  go: (next: string | undefined) => void;
  dnd: AssetDnd;
}) {
  const showBackpack = useSetting("files.showBackpack");
  return (
    <Toolbar aria-label="Assets tools" className="shrink-0 border-b px-2 py-1">
      <AssetsBreadcrumb
        project={project}
        current={current}
        inBackpack={inBackpack}
        go={go}
        dnd={dnd}
      />
      <InputGroup className="ml-auto h-6 w-36 min-w-16 shrink">
        <InputGroupAddon>
          <RiSearchLine />
        </InputGroupAddon>
        <ToolbarInput
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filter"
          aria-label="Filter assets"
          className="text-xs"
        />
      </InputGroup>
      <Hint label={grid ? "Show as list" : "Show as grid"}>
        <ToolbarButton
          size="icon-xs"
          variant="ghost"
          aria-label={grid ? "Show as list" : "Show as grid"}
          onClick={() => changeView(grid ? "list" : "grid")}
        >
          {grid ? <RiListUnordered /> : <RiLayoutGridLine />}
        </ToolbarButton>
      </Hint>
      <DropdownMenu>
        <Hint label="View options">
          <DropdownMenuTrigger
            render={<ToolbarButton size="icon-xs" variant="ghost" aria-label="View options" />}
          >
            <RiEyeLine />
          </DropdownMenuTrigger>
        </Hint>
        <DropdownMenuContent align="end" className="min-w-40">
          <DropdownMenuGroup>
            <DropdownMenuLabel>Sort By</DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={sort}
              onValueChange={(value) => {
                if (value === "name" || value === "kind") changeSort(value);
              }}
            >
              <DropdownMenuRadioItem value="name">Name</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="kind">Kind</DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuCheckboxItem
            checked={showBackpack}
            onCheckedChange={(on) => setSetting("files.showBackpack", on)}
          >
            Backpack
          </DropdownMenuCheckboxItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <span className="inline-flex">
        <NewMenu
          folder={current}
          onScript={newFile}
          onStyle={() => {
            const id = store.addStyle({ folder: current });
            store.inspectStyle(id);
            renameNew(id);
          }}
          onFolder={() => newFolder(current)}
          onSceneAdded={onSceneAdded}
          inBackpack={inBackpack}
        />
      </span>
      <Hint label="Project settings">
        <ToolbarButton
          size="icon-xs"
          variant={inspecting === "project" ? "secondary" : "ghost"}
          aria-label="Project settings"
          onClick={() => store.inspectProject()}
        >
          <RiSettingsLine />
        </ToolbarButton>
      </Hint>
    </Toolbar>
  );
}
