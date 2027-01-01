import { RiFileUploadLine } from "@remixicon/react";
import { FileInput, FileInputDropzone } from "@sprocket/ui/chrome/file-input";
import { useEffect, useRef, useState } from "react";
import { topDialog } from "../../shortcuts.ts";
import { filesTaken } from "../panels/assets/useFileDrop.ts";
import { openDropped } from "./openDropped.ts";

type Item = DataTransferItem & { getAsFileSystemHandle?: () => Promise<FileSystemHandle | null> };

/** The handles of dropped files, by name. They have to be asked for during the drop. */
async function handlesOf(items: DataTransferItemList) {
  const asked = [...items].flatMap((item: Item) =>
    item.kind === "file" && item.getAsFileSystemHandle
      ? [item.getAsFileSystemHandle().catch(() => null)]
      : [],
  );
  const handles = new Map<string, FileSystemFileHandle>();
  for (const handle of await Promise.all(asked))
    if (handle?.kind === "file") handles.set(handle.name, handle as FileSystemFileHandle);
  return handles;
}

/** Takes files dropped anywhere that nothing else wants, like a panel of assets. */
export function WindowDrop() {
  const [taken, setTaken] = useState(false);
  const handles = useRef<ReturnType<typeof handlesOf> | undefined>(undefined);
  useEffect(() => {
    // Below the window, where the drop zone listens, and after everything on the page.
    const over = (e: DragEvent) => setTaken(filesTaken(e) || !!topDialog(document));
    const drop = (e: DragEvent) => {
      const mine = !filesTaken(e) && !topDialog(document);
      handles.current = mine && e.dataTransfer ? handlesOf(e.dataTransfer.items) : undefined;
    };
    document.addEventListener("dragover", over);
    document.addEventListener("drop", drop);
    return () => {
      document.removeEventListener("dragover", over);
      document.removeEventListener("drop", drop);
    };
  }, []);
  return (
    <FileInput
      multiple
      value={[]}
      announcement={() => null}
      className="contents"
      onValueChange={(files) => {
        const asked = handles.current;
        handles.current = undefined;
        if (asked) void asked.then((found) => openDropped(files, found));
      }}
    >
      <FileInputDropzone
        target="document"
        hidden={taken}
        className="pointer-events-none fixed inset-x-0 bottom-10 z-50 mx-auto hidden min-h-0 w-fit flex-row rounded-full border-solid bg-popover px-4 py-2 text-sm text-fg shadow-lg data-dragging:not-[[hidden]]:flex"
      >
        <RiFileUploadLine className="size-4" aria-hidden="true" />
        Drop to open
      </FileInputDropzone>
    </FileInput>
  );
}
