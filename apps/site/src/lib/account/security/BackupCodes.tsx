import { Button } from "@sprocket/ui/chrome/button";
import { CopyButton } from "#lib/ui/CopyButton.tsx";

export function BackupCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const text = codes.join("\n");

  function download() {
    const url = URL.createObjectURL(
      new Blob([`Sprocket backup codes. Each one works once.\n\n${text}\n`]),
    );
    Object.assign(document.createElement("a"), {
      href: url,
      download: "sprocket-backup-codes.txt",
    }).click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="grid gap-3">
      <p className="text-sm">
        Save these backup codes. Each one signs you in once if you lose your phone, and Sprocket
        won't show them again.
      </p>
      <ul className="grid grid-cols-2 gap-x-6 gap-y-1 rounded-md bg-muted p-3 font-mono text-sm">
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <div className="flex items-center gap-2">
        <Button onClick={onDone}>Done</Button>
        <Button variant="outline" onClick={download}>
          Download
        </Button>
        <CopyButton text={text} label="Copy" />
      </div>
    </div>
  );
}
