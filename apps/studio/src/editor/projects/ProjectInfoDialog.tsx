import { plural } from "@sprocket/lang";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@sprocket/ui/chrome/dialog";
import { projectSceneWord } from "../../project/appProject.ts";
import { formatSize } from "../../project/assets.ts";
import { allScripts } from "../../project/model.ts";
import { useStudio } from "../../project/store.ts";
import { fullTime } from "../../time.ts";
import { useProjects } from "./projectDialogs.ts";
import { projectInfoRequest, projectSize } from "./projectInfo.ts";

export function ProjectInfoDialog() {
  const open = projectInfoRequest.useValue();
  return (
    <Dialog open={open} onOpenChange={projectInfoRequest.set}>
      <DialogContent className="sm:max-w-md">
        <ProjectInfo />
      </DialogContent>
    </Dialog>
  );
}

function ProjectInfo() {
  const project = useStudio((s) => s.project);
  const workspace = useStudio((s) => s.workspace);
  const entry = useProjects().find((p) => p.id === workspace);
  const size = projectSize(project);
  const word = projectSceneWord(project);
  const file = entry?.path ?? entry?.file;
  const contents = [
    plural(project.scenes.length, word),
    plural(allScripts(project).length, "script"),
  ].join(", ");
  return (
    <>
      <DialogHeader>
        <DialogTitle>{project.name}</DialogTitle>
        <DialogDescription>{contents}</DialogDescription>
      </DialogHeader>
      <dl className="grid gap-4 text-sm">
        <div className="grid gap-1.5">
          <Row name="Total Size" value={formatSize(size.total)} strong />
          <Row name="Scenes, scripts, and settings" value={formatSize(size.code)} />
          <Row name={`Images (${size.images.count})`} value={formatSize(size.images.bytes)} />
          <Row name={`Sounds (${size.sounds.count})`} value={formatSize(size.sounds.bytes)} />
          {size.fonts.count > 0 && (
            <Row name={`Fonts (${size.fonts.count})`} value={formatSize(size.fonts.bytes)} />
          )}
        </div>
        {entry && (
          <div className="grid gap-1.5 border-t pt-4">
            {file && <Row name="File" value={file} />}
            <Row name="Created" value={fullTime(entry.created)} />
            <Row name="Modified" value={fullTime(entry.modified)} />
          </div>
        )}
      </dl>
    </>
  );
}

function Row({ name, value, strong }: { name: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-6">
      <dt className={strong ? "font-medium" : "text-muted-fg"}>{name}</dt>
      <dd className="min-w-0 text-right wrap-anywhere tabular-nums">{value}</dd>
    </div>
  );
}
