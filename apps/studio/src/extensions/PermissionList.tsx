import { createTreeCollection, toggleTreeChecked, treeCheckedStates } from "@ui-sdk/core";
import type { Extension, Permission } from "@sprocket/lang";
import { Checkbox } from "@sprocket/ui/chrome/checkbox";
import { Label } from "@sprocket/ui/chrome/label";
import { cn } from "@sprocket/ui/lib/utils";
import { useId, useMemo } from "react";
import { byRisk, permissionInfo } from "./installed.ts";
import { ALL, groupPermissions, permissionNodes } from "./permissionGroups.ts";

/** What an extension asks for, in groups. A group's box checks everything in it. */
export function PermissionList({
  extension,
  granted,
  onChange,
  disabled,
  disabledWhy,
  note,
}: {
  extension: Extension;
  granted: readonly Permission[];
  onChange: (granted: Permission[]) => void;
  disabled?: boolean;
  disabledWhy?: string;
  /** Under a permission's detail, like when it was last used. */
  note?: (permission: Permission) => string;
}) {
  const id = useId();
  const groups = groupPermissions(byRisk(extension.permissions, extension));
  const tree = useMemo(
    () => createTreeCollection(permissionNodes(extension.permissions)),
    [extension.permissions],
  );
  const checked = treeCheckedStates(tree, [...granted]);
  const box = (key: string) => (
    <Checkbox
      id={`${id}${key}`}
      checked={checked(key)}
      disabled={disabled}
      disabledWhy={disabledWhy}
      onCheckedChange={() => onChange(toggleTreeChecked(tree, [...granted], key))}
    />
  );
  const parent = (key: string, name: string) => (
    <div className="flex items-center gap-2">
      {box(key)}
      <Label htmlFor={`${id}${key}`} className="text-sm">
        {name}
      </Label>
    </div>
  );
  const several = groups.length > 1;
  return (
    <div className="grid gap-3">
      {extension.permissions.length > 1 && parent(ALL, "All permissions")}
      {groups.map((group) => (
        <div
          key={group.key}
          role="group"
          aria-label={group.name}
          className={cn("grid gap-2.5", extension.permissions.length > 1 && "pl-6")}
        >
          {several && parent(group.key, group.name)}
          <ul className={cn("grid gap-2.5", several && "pl-6")}>
            {group.permissions.map((permission) => {
              const info = permissionInfo(permission, extension);
              return (
                <li key={permission} className="flex items-start gap-2">
                  {box(permission)}
                  <div className="grid min-w-0 gap-0.5">
                    <Label htmlFor={`${id}${permission}`} className="flex-wrap text-sm">
                      {info.action}
                      {info.risk === "high" && (
                        <span className="text-xs font-normal text-warning">High risk</span>
                      )}
                    </Label>
                    <span className="text-xs text-muted-fg">{info.detail}</span>
                    {note && <span className="text-xs text-muted-fg/80">{note(permission)}</span>}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}
