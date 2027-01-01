import { Button } from "@sprocket/ui/chrome/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@sprocket/ui/chrome/dialog";
import { record } from "./activity.ts";
import { closeExtensionDialog, extensionDialog, type ExtensionDialogRequest } from "./dialogs.ts";
import { PanelParts } from "./PanelParts.tsx";
import { TeamLinks } from "../links/rule.ts";
import { catalogEntry } from "./installed.ts";
import { useKept } from "../ui/useKept.ts";

/** A dialog an extension asked for, drawn from its parts like a panel. */
export function ExtensionDialog() {
  const request = extensionDialog.useValue();
  const large = useKept(request)?.dialog.size === "large";
  return (
    <Dialog open={!!request} onOpenChange={(open) => !open && closeExtensionDialog()}>
      <DialogContent size={large ? "large" : undefined}>
        {request && <Body request={request} />}
      </DialogContent>
    </Dialog>
  );
}

function Body({ request: { dialog, extension } }: { request: ExtensionDialogRequest }) {
  const press = (action: string, label: string) => {
    record(
      extension,
      { action: `You pressed “${label}” in “${dialog.title}”`, outcome: "info" },
      { quiet: true },
    );
    closeExtensionDialog(action);
  };
  return (
    <>
      {" "}
      <DialogHeader>
        {dialog.eyebrow && <p className="text-xs text-muted-fg">{dialog.eyebrow}</p>}
        <DialogTitle className="font-heading text-lg font-semibold">{dialog.title}</DialogTitle>
        {dialog.summary && <p className="text-sm text-muted-fg">{dialog.summary}</p>}
      </DialogHeader>
      <div className="flex min-h-0 flex-col">
        <div className="grid min-h-0 flex-1 content-start gap-4 overflow-auto p-4">
          <TeamLinks.Provider value={catalogEntry(extension)?.extension.builtIn === true}>
            <PanelParts nodes={dialog.body} onAction={press} />
          </TeamLinks.Provider>
        </div>
        <DialogFooter className="shrink-0 items-center sm:justify-start">
          {dialog.note && <span className="text-xs text-muted-fg">{dialog.note}</span>}
          <div className="ml-auto flex gap-2">
            {dialog.buttons.map((b) => (
              <Button
                key={b.action}
                variant={b.primary ? "default" : "outline"}
                onClick={() => press(b.action, b.label)}
              >
                {b.label}
              </Button>
            ))}
          </div>
        </DialogFooter>
      </div>
    </>
  );
}
