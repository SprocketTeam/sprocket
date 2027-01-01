import { useEffect } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@sprocket/ui/chrome/alert-dialog";
import { getAccount, onAccountChange, refreshAccount, useAccount } from "../account/client.ts";
import { startSettingsSync, useSyncState } from "../account/settingsSync.ts";
import { ruleOfAccount, setLinkRule } from "../links/rule.ts";
import { setRoomsOff } from "../networking/roomsOff.ts";
import { getSetting, setSettings, useSetting } from "../settings.ts";
import { setUsername } from "./blocks.ts";
import { watchSaves } from "./publish.ts";

// A project can send what it reads anywhere, so a child's stays here (ADR 0079).
setUsername(() => (getAccount()?.child ? "" : (getAccount()?.user?.username ?? "")));
setRoomsOff(() => !!getAccount()?.child);
setLinkRule({
  get: () => ruleOfAccount(getAccount()),
  subscribe: onAccountChange,
  retry: refreshAccount,
});

// Only accounts this new are asked, so people who signed up before this aren't.
const NEW_ACCOUNT_MS = 7 * 24 * 60 * 60 * 1000;
const openedAt = Date.now();

/** Starts settings sync and uploads on save, and asks a new account once how to upload. */
export function AccountSync() {
  useEffect(() => startSettingsSync(), []);
  useEffect(() => watchSaves(), []);
  const user = useAccount()?.user;
  const asked = useSetting("cloud.uploadAsked");
  const sync = useSyncState();
  const isNew = user?.createdAt !== undefined && user.createdAt > openedAt - NEW_ACCOUNT_MS;
  // Waits for synced settings, which may already have the answer from another device.
  const open = Boolean(isNew && !asked && sync.status !== "syncing");
  // Closing the dialog after a button also calls this, which mustn't answer again.
  const choose = (upload: "auto" | "manual") => {
    if (!getSetting("cloud.uploadAsked"))
      setSettings({ "cloud.upload": upload, "cloud.uploadAsked": true });
  };
  return (
    <AlertDialog open={open} onOpenChange={(next) => !next && choose("manual")}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Upload projects to Sprocket Cloud?</AlertDialogTitle>
          <AlertDialogDescription>
            Sprocket Cloud keeps a copy of your projects with your account, so you can open them on
            any device. Upload every project each time you save, or choose which projects to upload.
            You can change this in Settings.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => choose("manual")}>Upload Manually</AlertDialogCancel>
          <AlertDialogAction onClick={() => choose("auto")}>Upload Automatically</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
