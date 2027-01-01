import { RiCheckLine, RiCloudLine, RiErrorWarningLine, RiLoader4Line } from "@remixicon/react";
import { cn } from "@sprocket/ui/lib/utils";
import { useEffect, useState } from "react";
import { isDesktop } from "../desktop/platform.ts";
import { save, saveNow } from "../editor/projects/actions.ts";
import { StatusItem } from "../editor/shell/StatusItem.tsx";
import { findEntry } from "../project/files.ts";
import { deviceSave, deviceSaveFor } from "../project/saveStatus.ts";
import { store, useStudio } from "../project/store.ts";
import { CloudFailedNote } from "./CloudSaveNote.tsx";
import { cloudNeedOf, uploadProject, uploadWaiting } from "./publish.ts";
import { cloudSave, cloudSaveFor, teamSaveRequest } from "./saveState.ts";
import { teamLinkOf, useTeamLink } from "./teamLink.ts";

const SAVED_SHOWN_MS = 2000;

/** One place for saving: what's happening or just happened, or else what the cloud doesn't have yet. */
export function SaveItem() {
  const [shown, setShown] = useState<string | null>(null);
  const workspace = useStudio((s) => s.workspace);
  const cloud = cloudSaveFor(cloudSave.useValue(), workspace);
  const device = deviceSaveFor(deviceSave.useValue(), workspace);
  useEffect(() => {
    let last = store.state.savedAt;
    let lastCloud = cloudSave.get();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const show = (text: string) => {
      setShown(text);
      clearTimeout(timer);
      timer = setTimeout(() => setShown(null), SAVED_SHOWN_MS);
    };
    const stopStore = store.subscribe(() => {
      const { savedAt } = store.state;
      if (savedAt === last) return;
      last = savedAt;
      const { workspace, project } = store.state;
      if (savedAt !== null)
        show(`Saved as ${findEntry(workspace)?.file?.replace(/\.[^.]+$/, "") || project.name}`);
    });
    // An upload can finish well after the save that started it.
    const stopCloud = cloudSave.subscribe(() => {
      const next = cloudSave.get();
      if (next === lastCloud) return;
      lastCloud = next;
      if (next.status === "saved" && next.workspace === store.state.workspace)
        show(`Uploaded to ${teamLinkOf(next.workspace)?.name || "Sprocket Cloud"}`);
    });
    return () => {
      stopStore();
      stopCloud();
      clearTimeout(timer);
    };
  }, []);
  if (device.status === "failed")
    return (
      <StatusItem
        label={device.error}
        onClick={() => {
          const entry = findEntry(workspace);
          void (entry?.file || entry?.path ? saveNow() : save({ as: true }));
        }}
      >
        <RiErrorWarningLine className="size-3.5 text-warning" />
        Couldn't save
      </StatusItem>
    );
  const busy =
    device.status === "saving" ? "Saving…" : cloud.status === "saving" ? "Uploading…" : null;
  if (!busy && cloud.status === "failed" && cloud.problem)
    return (
      <StatusItem label={cloud.error} onClick={() => teamSaveRequest.set(workspace)}>
        <RiErrorWarningLine className="size-3.5 text-warning" />
        Saved locally, not to {teamLinkOf(workspace)?.name || "the team"}
      </StatusItem>
    );
  if (!busy && cloud.status === "failed") return <CloudFailedNote failed={cloud} />;
  const note = busy ?? shown;
  const Icon = busy ? RiLoader4Line : RiCheckLine;
  return (
    <>
      <span role="status" className={cn("flex items-center gap-1", note && "px-1.5")}>
        {note && (
          <>
            <Icon className={cn("size-3.5", busy && "animate-spin")} />
            <span className="sr-only sm:not-sr-only">{note}</span>
          </>
        )}
      </span>
      {!note && <CloudItem />}
    </>
  );
}

function savedWhere(workspace: string) {
  const entry = findEntry(workspace);
  const file = entry?.path ?? entry?.file;
  return file ? `to ${file}` : isDesktop() ? "on this computer" : "in this browser";
}

function CloudItem() {
  const need = useStudio(cloudNeedOf);
  const workspace = useStudio((s) => s.workspace);
  const waiting = uploadWaiting.useValue() === workspace;
  const team = useTeamLink(workspace);
  const place = team?.name || (team ? "the team" : "Sprocket Cloud");
  if (!need) return null;
  return (
    <StatusItem
      onClick={() => void uploadProject()}
      label={
        waiting
          ? "Uploads are at least a minute apart. Click to upload now."
          : need === "new"
            ? `This project is saved ${savedWhere(workspace)}. Click to save it to ${place} too.`
            : `Changed since it was last saved to ${place}`
      }
    >
      <RiCloudLine className="size-3.5" />
      <span className="sr-only sm:not-sr-only">
        {waiting ? "Waiting to upload" : team ? "Save to Team" : "Save to Cloud"}
      </span>
    </StatusItem>
  );
}
