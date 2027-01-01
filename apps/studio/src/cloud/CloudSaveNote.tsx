import { RiErrorWarningLine } from "@remixicon/react";
import { Button } from "@sprocket/ui/chrome/button";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@sprocket/ui/chrome/popover";
import { useState } from "react";
import { openSignIn } from "../account/client.ts";
import { uploadProject, uploadsStopped } from "./publish.ts";
import { localSaveOf, type CloudSave } from "./saveState.ts";
import { desktopOs, isDesktop } from "../desktop/platform.ts";
import { findEntry } from "../project/files.ts";
import { useStudio } from "../project/store.ts";
import { useSetting } from "../settings.ts";
import { Hint } from "../ui/Hint.tsx";
import { save } from "../editor/projects/actions.ts";
import { notify } from "../editor/shell/notifications.ts";

async function showInFolder(path: string) {
  try {
    const { revealItemInDir } = await import("@tauri-apps/plugin-opener");
    await revealItemInDir(path);
  } catch {
    notify({ title: "Couldn't show the file", detail: path, kind: "error" });
  }
}

export function CloudFailedNote({ failed }: { failed: Extract<CloudSave, { status: "failed" }> }) {
  const [open, setOpen] = useState(false);
  const workspace = useStudio((s) => s.workspace);
  const auto = useSetting("cloud.upload") === "auto" && !uploadsStopped(workspace);
  // Read when shown: saving can link a file or path without changing the studio's state.
  const local = localSaveOf(findEntry(workspace), {
    desktop: isDesktop(),
    picker: typeof window !== "undefined" && "showSaveFilePicker" in window,
  });
  const close = (run: () => void) => () => {
    setOpen(false);
    run();
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Hint label="Show details">
        <PopoverTrigger className="flex h-full items-center gap-1 px-2 hover:bg-fg/10 md:px-1.5">
          <RiErrorWarningLine className="size-3.5 text-warning" />
          Saved locally (cloud save failed)
        </PopoverTrigger>
      </Hint>
      <PopoverContent side="top" align="end" className="w-80 gap-3">
        <PopoverHeader>
          <PopoverTitle>Couldn't save to Sprocket Cloud</PopoverTitle>
          <PopoverDescription>
            {failed.error}
            {auto && !failed.signedOut && " It tries again the next time you save."}
          </PopoverDescription>
        </PopoverHeader>
        <div className="flex flex-col gap-1.5">
          <span className="font-medium">Your project is safe on this device.</span>
          {local.kind === "path" && (
            <>
              <span className="text-muted-fg">It's saved at</span>
              <code className="rounded-md bg-muted px-1.5 py-1 font-mono text-[11px] break-all">
                {local.path}
              </code>
            </>
          )}
          {local.kind === "file" && (
            <span className="text-muted-fg">
              It's saved in this browser and to {local.name}, the file you picked.
            </span>
          )}
          {local.kind === "browser" && (
            <span className="text-muted-fg">
              {local.desktop
                ? "It's saved in the app's storage. Use Save As to keep it as a file you can find and move."
                : "It's saved in this browser's storage, so only this browser has it. Use Save As to keep it as a file you can find and move."}
            </span>
          )}
        </div>
        <div className="flex justify-end gap-1.5">
          {local.kind === "path" ? (
            <Button size="sm" variant="outline" onClick={() => void showInFolder(local.path)}>
              {desktopOs() === "mac" ? "Show in Finder" : "Show in Folder"}
            </Button>
          ) : (
            <Button size="sm" variant="outline" onClick={close(() => void save({ as: true }))}>
              Save As…
            </Button>
          )}
          {failed.signedOut ? (
            <Button size="sm" onClick={close(() => openSignIn("signIn", "save"))}>
              Sign In
            </Button>
          ) : (
            <Button size="sm" onClick={close(() => void uploadProject({ quiet: true }))}>
              Retry
            </Button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
