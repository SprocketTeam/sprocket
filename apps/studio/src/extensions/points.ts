import {
  extensions,
  isCorePermission,
  itemsForPoint,
  PERMISSION_INFO,
  type ContributionPoint,
  type Extension,
  type ExtensionManifest,
  type Permission,
  type PermissionInfo,
  type PointContribution,
} from "@sprocket/lang";

export interface DefinedPoint {
  point: ContributionPoint;
  extension: Pick<Extension, "id" | "name">;
}

/** Points the running extensions define. If two define the same id, the first one keeps it. */
export function definedPoints(list: readonly ExtensionManifest[] = extensions()): DefinedPoint[] {
  const out = new Map<string, DefinedPoint>();
  for (const extension of list)
    for (const point of extension.contributionPoints ?? [])
      if (!out.has(point.id))
        out.set(point.id, { point, extension: { id: extension.id, name: extension.name } });
  return [...out.values()];
}

export const findPoint = (id: string, list?: readonly ExtensionManifest[]) =>
  definedPoints(list).find((p) => p.point.id === id);

const checked = new WeakMap<object, WeakMap<ContributionPoint, ReturnType<typeof itemsForPoint>>>();

function itemsOf(point: ContributionPoint, list: unknown[]) {
  let byPoint = checked.get(list);
  if (!byPoint) checked.set(list, (byPoint = new WeakMap()));
  let result = byPoint.get(point);
  if (!result) byPoint.set(point, (result = itemsForPoint(point, list)));
  return result;
}

/** What each running extension adds to a point, checked against the point's schema now. */
export function contributionsTo(
  id: string,
  list: readonly Extension[] = extensions(),
): PointContribution[] {
  const defined = findPoint(id, list);
  if (!defined) return [];
  return list.flatMap((extension) => {
    const raw = extension.contributes[id];
    if (!raw?.length) return [];
    const { items, problems } = itemsOf(defined.point, raw);
    return [{ extension: { id: extension.id, name: extension.name }, items, problems }];
  });
}

/** Plain words for a permission: the studio's own, or a point's, from whoever defines it. */
export function permissionInfo(
  permission: Permission,
  list: readonly ExtensionManifest[] = extensions(),
): PermissionInfo {
  if (isCorePermission(permission)) return PERMISSION_INFO[permission];
  const defined = findPoint(permission, list);
  if (defined)
    return {
      title: defined.point.title,
      action: defined.point.action,
      detail: `${defined.point.detail} (Defined by ${defined.extension.name}.)`,
      risk: "low",
    };
  return {
    title: permission,
    action: `Add ${permission}`,
    detail: "None of your extensions use these yet, so it does nothing for now.",
    risk: "low",
  };
}
