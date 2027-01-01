import type { Permission } from "@sprocket/lang";

/** The box that checks everything. Its key can't be a permission's. */
export const ALL = ":all";

const GROUPS: { key: string; name: string; permissions: Permission[] }[] = [
  {
    key: ":data",
    name: "Data and internet",
    permissions: ["network", "storage", "account", "clipboard"],
  },
  {
    key: ":project",
    name: "Your projects",
    permissions: ["sourceControl", "workspaces", "testing", "variables"],
  },
  { key: ":app", name: "Your running app", permissions: ["keyboard", "timers"] },
];
/** Also what adds to another extension's contribution point. */
const EDITOR = { key: ":editor", name: "The editor" };

/** The permissions by what they reach, without empty groups and in the order given. */
export function groupPermissions(permissions: readonly Permission[]) {
  const known = new Set(GROUPS.flatMap((g) => g.permissions));
  return [
    ...GROUPS.map((g) => ({
      key: g.key,
      name: g.name,
      permissions: permissions.filter((p) => g.permissions.includes(p)),
    })),
    { ...EDITOR, permissions: permissions.filter((p) => !known.has(p)) },
  ].filter((g) => g.permissions.length);
}

export const permissionNodes = (permissions: readonly Permission[]) => [
  { key: ALL, parent: null },
  ...groupPermissions(permissions).flatMap((g) => [
    { key: g.key, parent: ALL },
    ...g.permissions.map((p) => ({ key: p, parent: g.key })),
  ]),
];
