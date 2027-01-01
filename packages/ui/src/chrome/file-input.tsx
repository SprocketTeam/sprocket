import * as React from "react";
import * as FileInputPrimitive from "@ui-sdk/react/file-input";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { RiCloseLine, RiFileLine } from "@remixicon/react";
import { cn } from "@sprocket/ui/lib/utils";

import { Button } from "@sprocket/ui/chrome/button";

function FileInput({
  className,
  ...props
}: React.ComponentProps<typeof FileInputPrimitive.FileInput>) {
  return <FileInputPrimitive.FileInput className={cn("grid gap-2", className)} {...props} />;
}

function FileInputTrigger({
  ...props
}: React.ComponentProps<typeof FileInputPrimitive.FileInputTrigger>) {
  return (
    <FileInputPrimitive.FileInputTrigger
      render={<Button type="button" variant="link" />}
      {...props}
    />
  );
}

function FileInputDropzone({
  className,
  ...props
}: React.ComponentProps<typeof FileInputPrimitive.FileInputDropzone>) {
  return (
    <FileInputPrimitive.FileInputDropzone
      className={cn(
        "motion-hover flex min-h-20 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-input p-3 text-center text-xs text-muted-fg data-drag-accept:border-primary data-drag-accept:bg-primary/5 data-drag-reject:border-destructive",
        className,
      )}
      {...props}
    />
  );
}

/** The chosen files, each with a button that removes it. */
function FileInputList({
  className,
  ...props
}: Omit<React.ComponentProps<typeof FileInputPrimitive.FileInputList>, "children">) {
  return (
    <FileInputPrimitive.FileInputList
      className={cn("grid gap-1 empty:hidden", className)}
      {...props}
    >
      <FileInputPrimitive.FileInputItem className="flex h-8 items-center gap-2 rounded-md border px-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/30">
        {({ file }) => (
          <>
            <RiFileLine className="size-3.5 shrink-0 text-muted-fg" aria-hidden="true" />
            <span className="truncate">{file.name}</span>
            <span className="ml-auto shrink-0 text-muted-fg">
              {FileInputPrimitive.formatFileSize(file.size)}
            </span>
            <FileInputPrimitive.FileInputItemRemove
              render={<Button type="button" variant="ghost" size="icon-xs" />}
            >
              <RiCloseLine aria-hidden="true" />
            </FileInputPrimitive.FileInputItemRemove>
          </>
        )}
      </FileInputPrimitive.FileInputItem>
    </FileInputPrimitive.FileInputList>
  );
}

let picker:
  | ((props: React.ComponentProps<typeof FileInputPrimitive.FileInput>) => void)
  | undefined;

/** Opens the file picker from code, during a press. Gives no files when it's canceled. */
function pickFiles({ accept, multiple }: { accept?: string; multiple?: boolean }): Promise<File[]> {
  if (!picker) {
    const root = createRoot(document.body.appendChild(document.createElement("div")));
    let asked = 0;
    picker = (props) =>
      flushSync(() => root.render(<FileInputPrimitive.FileInput key={++asked} {...props} />));
  }
  const controller = FileInputPrimitive.createFileInputController();
  return new Promise((resolve) => {
    const end = (files: File[]) => {
      document.removeEventListener("cancel", canceled, true);
      resolve(files);
    };
    const canceled = (event: Event) => {
      if (event.target instanceof HTMLInputElement && event.target.type === "file") end([]);
    };
    document.addEventListener("cancel", canceled, true);
    picker!({
      controller,
      accept,
      multiple,
      announcement: () => null,
      // Whoever asked says what it can't use.
      onValueChange: (files, { rejected }) => end([...files, ...rejected.map(({ file }) => file)]),
      onReject: (rejected) => end(rejected.map(({ file }) => file)),
    });
    controller.open();
  });
}

export {
  createFileInputController,
  type FileInputValueChangeDetails,
} from "@ui-sdk/react/file-input";
export { FileInput, FileInputDropzone, FileInputList, FileInputTrigger, pickFiles };
