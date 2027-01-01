import { FieldError } from "@sprocket/ui/chrome/field";
import { Button } from "@sprocket/ui/chrome/button";
import { useEffect, useState } from "react";
import { errorOf } from "#lib/account/client.ts";
import { downloadChild, type Who } from "./downloadChild.ts";

const HOUR = 60 * 60 * 1000;
const keyOf = (username: string) => `sprocket-downloaded:${username}`;

/** Kept for the tab, because deleting can send them to sign in again and back. */
const downloadedLately = (username: string) =>
  Date.now() - Number(sessionStorage.getItem(keyOf(username)) ?? 0) < HOUR;

/** Download, and Delete Account, which waits for it. */
export function DeleteChild({
  who,
  username,
  onDelete,
}: {
  who: Who;
  username: string;
  onDelete: () => Promise<void>;
}) {
  const [progress, setProgress] = useState<string>();
  const [downloaded, setDownloaded] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [problem, setProblem] = useState<string>();

  // After the page shows, because the server can't know.
  useEffect(() => setDownloaded(downloadedLately(username)), [username]);

  async function download() {
    setProblem(undefined);
    setProgress("Downloading…");
    try {
      const zip = await downloadChild(who, (done, total) => {
        if (total) setProgress(`Downloading ${done} of ${total}…`);
      });
      const url = URL.createObjectURL(zip);
      Object.assign(document.createElement("a"), {
        href: url,
        download: `Sprocket ${username}.zip`,
      }).click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      sessionStorage.setItem(keyOf(username), String(Date.now()));
      setDownloaded(true);
    } catch (error) {
      setProblem(errorOf(error, "Couldn't download the account."));
    }
    setProgress(undefined);
  }

  async function remove() {
    setProblem(undefined);
    setDeleting(true);
    try {
      await onDelete();
      sessionStorage.removeItem(keyOf(username));
    } catch (error) {
      setProblem(errorOf(error, "Couldn't delete the account."));
      setDeleting(false);
    }
  }

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap gap-2">
        <Button
          size="lg"
          variant="outline"
          disabled={!!progress || deleting}
          onClick={() => void download()}
        >
          {progress ?? "Download"}
        </Button>
        <Button
          size="lg"
          variant="destructive"
          disabled={!!progress || deleting}
          disabledWhy={downloaded ? undefined : "Download their data first"}
          confirm={{
            title: `Delete “${username}”?`,
            description:
              "This can't be undone. Make sure that the download is saved and opens. Their projects in Sprocket Cloud and lesson progress are deleted.",
            action: "Delete Account",
          }}
          onClick={() => void remove()}
        >
          Delete Account…
        </Button>
      </div>
      {!downloaded && (
        <p className="text-sm text-muted-fg">Download their data before you delete the account.</p>
      )}
      <FieldError className="text-sm">{problem}</FieldError>
    </div>
  );
}
