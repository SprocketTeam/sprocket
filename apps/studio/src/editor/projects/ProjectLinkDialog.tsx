import { RiFileLine, RiGamepadLine, RiLayoutRowLine, RiPuzzle2Line } from "@remixicon/react";
import { useState } from "react";
import { Button } from "@sprocket/ui/chrome/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogLoading,
  DialogTitle,
} from "@sprocket/ui/chrome/dialog";
import { formatSize } from "../../project/assets.ts";
import { useKept } from "../../ui/useKept.ts";
import {
  closeProjectLink,
  EXTENSION_STATE_TEXT,
  projectLink,
  type LinkedProject,
} from "./projectLink.ts";

const TYPE = {
  app: { name: "App", icon: RiLayoutRowLine },
  game: { name: "Game", icon: RiGamepadLine },
} as const;

export function ProjectLinkDialog() {
  const link = projectLink.useValue();
  const shown = useKept(link);
  return (
    <Dialog
      open={!!link}
      onOpenChange={(open) => !open && link?.state !== "opening" && closeProjectLink()}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Make a Copy</DialogTitle>
          {shown && (
            <DialogDescription className="truncate">
              From {"linked" in shown ? shown.linked.host : new URL(shown.url).host}
            </DialogDescription>
          )}
        </DialogHeader>
        {shown && shown.state !== "error" && <DialogLoading />}
        {shown?.state === "error" && (
          <p className="text-sm text-destructive" role="alert">
            {shown.message}
          </p>
        )}
        {shown && "linked" in shown && <Details linked={shown.linked} />}
        <DialogFooter>
          <Button
            variant="outline"
            disabled={shown?.state === "opening"}
            onClick={() => closeProjectLink()}
          >
            Cancel
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Details({ linked }: { linked: LinkedProject }) {
  const { project } = linked;
  const type = TYPE[project.type as keyof typeof TYPE];
  const Icon = type?.icon ?? RiFileLine;
  const [broken, setBroken] = useState(false);
  return (
    <div className="grid gap-4">
      <div className="flex items-center gap-3">
        <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-muted">
          {linked.thumbnail && !broken ? (
            <img
              src={linked.thumbnail}
              alt=""
              draggable={false}
              onError={() => setBroken(true)}
              className="size-full object-contain p-1.5"
            />
          ) : (
            <Icon className="size-6 text-muted-fg" aria-hidden />
          )}
        </div>
        <div className="grid min-w-0 gap-0.5">
          <span className="truncate font-medium">{project.name}</span>
          <span className="text-xs text-muted-fg">
            {[
              type?.name,
              `${project.scenes.length} ${project.scenes.length === 1 ? "scene" : "scenes"}`,
              formatSize(linked.size),
            ]
              .filter(Boolean)
              .join(", ")}
          </span>
        </div>
      </div>
      {linked.extensions.length > 0 && (
        <div className="grid gap-1.5">
          <h3 className="text-xs font-medium text-muted-fg">Extensions</h3>
          <ul className="grid gap-1">
            {linked.extensions.map((ext) => (
              <li key={ext.id} className="flex items-center gap-2 text-sm">
                <RiPuzzle2Line className="size-4 shrink-0 text-muted-fg" aria-hidden />
                <span className="truncate">{ext.name}</span>
                <span className="ml-auto shrink-0 text-xs text-muted-fg">
                  {EXTENSION_STATE_TEXT[ext.state](ext)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
