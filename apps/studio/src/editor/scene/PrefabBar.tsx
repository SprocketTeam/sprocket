// import { RiArrowLeftLine } from "@remixicon/react";
import { RiBox3Line, RiQuestionMark } from "@remixicon/react";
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
// import { Button } from "@sprocket/ui/chrome/button";
import { findScene, hasOwnScene, type Scene } from "../../project/model.ts";
import { projectPrefabWord } from "../../project/appProject.ts";
import { useStudio } from "../../project/store.ts";
import { Hint } from "../../ui/Hint.tsx";
import { leavePrefab, usePrefabTrail } from "./prefabMode.ts";
import { Button } from "@sprocket/ui/chrome/button";
import { ToolbarItem } from "@sprocket/ui/chrome/toolbar";
import { docsPageUrl } from "@sprocket/course";

/** Marks a prefab wherever it's listed. */
export function PrefabMark({ className }: { className?: string }) {
  const label = useStudio((s) => projectPrefabWord(s.project, { capital: true }));
  return (
    <Hint
      label={
        <div className="flex items-center gap-1">
          {label}
          <Button
            variant="secondary"
            size="icon-2xs"
            render={
              <a href={docsPageUrl("scenes/prefabs")} target="_blank" rel="noopener noreferrer" />
            }
          >
            <RiQuestionMark />
          </Button>
        </div>
      }
    >
      <RiBox3Line aria-label={label} className={cn("size-3 shrink-0 text-info", className)} />
    </Hint>
  );
}

/** In place of the scene tabs while a prefab is open: where it was opened from, and Back. */
export function PrefabBar({ scene }: { scene: Scene }) {
  const project = useStudio((s) => s.project);
  const trail = usePrefabTrail();
  const from = trail.flatMap((id, index) => {
    const at = findScene(project, id);
    return at ? [{ scene: at, index }] : [];
  });
  return (
    <div className="flex min-w-0 items-center gap-1">
      {/* <Button size="xs" variant="ghost" onClick={() => leavePrefab()}>
        <RiArrowLeftLine /> Back
      </Button> */}
      <Breadcrumb className="min-w-0">
        <BreadcrumbList className="flex-nowrap gap-0.5 text-xs">
          {from.map(({ scene: s, index }) => (
            <Fragment key={s.id}>
              <BreadcrumbItem className="min-w-0">
                <BreadcrumbLink
                  render={<ToolbarItem />}
                  className="max-w-32 truncate"
                  onClick={() => leavePrefab(index)}
                >
                  {s.name}
                </BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator />
            </Fragment>
          ))}
          <BreadcrumbItem className="min-w-0">
            <BreadcrumbPage className="flex min-w-0 items-center gap-1">
              <RiBox3Line aria-hidden className="size-3.5 shrink-0 text-info" />
              <span className="truncate">{scene.name}</span>
            </BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
      <span className="min-w-0 truncate text-2xs text-muted-fg">
        {hasOwnScene(project, scene.id)
          ? projectPrefabWord(project, { capital: true })
          : `Built-in ${projectPrefabWord(project)}`}
      </span>
    </div>
  );
}
