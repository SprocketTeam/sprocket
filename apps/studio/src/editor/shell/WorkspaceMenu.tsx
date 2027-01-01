import { RiLayoutLine, RiSaveLine, RiSettings3Line } from "@remixicon/react";
import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@sprocket/ui/chrome/dropdown-menu";
import { CommandMenuItem } from "../../ui/CommandMenuItem.tsx";
import { WorkspaceIcon } from "./WorkspaceIcon.tsx";
import { leaveReason, useWorkspaceGroups, valueOf } from "./workspaceMenu.ts";
import { openWorkspaces, useCurrentWorkspace, type WorkspaceDialogTarget } from "./workspaces.ts";

export { WorkspacesDialog } from "./WorkspacesDialog.tsx";

export function WorkspacesSubmenu() {
  const groups = useWorkspaceGroups();
  const current = useCurrentWorkspace();
  const value = valueOf(current);
  const reason = leaveReason(current);

  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <RiLayoutLine /> Workspaces
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent className="min-w-56">
        <DropdownMenuRadioGroup value={value}>
          {groups.map((group) => (
            <DropdownMenuGroup key={group.label}>
              <DropdownMenuLabel>{group.label}</DropdownMenuLabel>
              {group.entries.map((entry) => (
                <DropdownMenuRadioItem
                  key={entry.value}
                  value={entry.value}
                  disabledWhy={entry.value === value ? undefined : reason}
                  onClick={entry.open}
                >
                  <WorkspaceIcon name={entry.icon} />
                  <span className="truncate">{entry.name}</span>
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuGroup>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        {current.forced && <CommandMenuItem id="workspace.exit" dropdown />}
        <DropdownMenuItem onClick={() => openWorkspaces({ select: "new", copyFrom: "current" })}>
          <RiSaveLine /> Save Current as Workspace…
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => openWorkspaces({ select: value as WorkspaceDialogTarget["select"] })}
        >
          <RiSettings3Line /> Manage Workspaces…
        </DropdownMenuItem>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}
