import { cn } from "@sprocket/ui/lib/utils";
import { Fragment } from "react";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@sprocket/ui/chrome/breadcrumb";
import type { Project } from "../../../project/model.ts";
import type { AssetDnd } from "./assetDnd.ts";
import { useDropMark } from "./assetPicks.ts";
import { BACKPACK, chainOf } from "./places.ts";

export function AssetsBreadcrumb({
  project,
  current,
  inBackpack,
  go,
  dnd,
}: {
  project: Project;
  current: string | undefined;
  inBackpack: boolean;
  go: (next: string | undefined) => void;
  dnd: AssetDnd;
}) {
  const crumbs: { key: string; label: string; folder: string | undefined }[] = [
    { key: "top", label: project.name || "Assets", folder: undefined },
    ...(inBackpack
      ? [{ key: BACKPACK, label: "Backpack", folder: BACKPACK }]
      : chainOf(project, current).map((f) => ({ key: f.id, label: f.name, folder: f.id }))),
  ];

  return (
    <Breadcrumb className="min-w-0 flex-1 overflow-hidden">
      <BreadcrumbList className="flex-nowrap gap-0.5">
        {crumbs.map((crumb, i) => {
          const last = i === crumbs.length - 1;
          const key = `crumb:${crumb.key}`;
          return (
            <Fragment key={crumb.key}>
              {i > 0 && <BreadcrumbSeparator />}
              <Crumb id={key} folder={crumb.folder} dnd={dnd}>
                {last ? (
                  <BreadcrumbPage className="max-w-40 truncate">{crumb.label}</BreadcrumbPage>
                ) : (
                  <BreadcrumbLink
                    render={<button type="button" />}
                    className="max-w-40 truncate"
                    onClick={() => go(crumb.folder)}
                  >
                    {crumb.label}
                  </BreadcrumbLink>
                )}
              </Crumb>
            </Fragment>
          );
        })}
      </BreadcrumbList>
    </Breadcrumb>
  );
}

function Crumb({
  id,
  folder,
  dnd,
  children,
}: {
  id: string;
  folder: string | undefined;
  dnd: AssetDnd;
  children: React.ReactNode;
}) {
  return (
    <BreadcrumbItem
      {...dnd.placeDrop(id, folder)}
      className={cn("min-w-0 rounded-sm px-1", useDropMark(id, false))}
    >
      {children}
    </BreadcrumbItem>
  );
}
