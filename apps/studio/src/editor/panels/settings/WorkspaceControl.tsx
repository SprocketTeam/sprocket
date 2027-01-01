import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@sprocket/ui/chrome/select";
import { leaveReason, useWorkspaceGroups, valueOf } from "../../shell/workspaceMenu.ts";
import { useCurrentWorkspace } from "../../shell/workspaces.ts";

export function WorkspaceControl({ id }: { id: string }) {
  const groups = useWorkspaceGroups();
  const current = useCurrentWorkspace();
  return (
    <Select
      value={valueOf(current)}
      onValueChange={(value) =>
        groups
          .flatMap((g) => g.entries)
          .find((e) => e.value === value)
          ?.open()
      }
    >
      <SelectTrigger
        id={id}
        size="sm"
        className="mt-2 w-full max-w-56"
        aria-label="Workspace"
        disabledWhy={leaveReason(current)}
      >
        <SelectValue>{current.name}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {groups.map((group) => (
          <SelectGroup key={group.label}>
            <SelectLabel>{group.label}</SelectLabel>
            {group.entries.map((entry) => (
              <SelectItem key={entry.value} value={entry.value}>
                {entry.name}
              </SelectItem>
            ))}
          </SelectGroup>
        ))}
      </SelectContent>
    </Select>
  );
}
