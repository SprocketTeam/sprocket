import { PRODUCT } from "@sprocket/course";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@sprocket/ui/chrome/dialog";
import { setAboutOpen, useAboutOpen } from "./about.ts";
import { COMMIT, DESCRIPTION, LICENSE, OTHER_LICENSES, VERSION } from "./aboutInfo.ts";

// Outside the menus so it stays open when the menu that opened it closes.
export function AboutDialog() {
  const open = useAboutOpen();
  return (
    <Dialog open={open} onOpenChange={setAboutOpen}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{PRODUCT}</DialogTitle>
          <DialogDescription>
            Version {VERSION}
            {COMMIT && ` (${COMMIT})`}
          </DialogDescription>
        </DialogHeader>
        <p className="text-sm">{DESCRIPTION}</p>
        <section className="grid gap-1.5">
          <h3 className="font-medium">License</h3>
          <pre
            // It scrolls, so the keyboard has to reach it.
            tabIndex={0}
            aria-label="License"
            className="max-h-52 overflow-auto rounded-md border bg-muted/40 p-3 font-mono text-[11px] whitespace-pre-wrap outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {LICENSE.trim()}
          </pre>
        </section>
        <section className="grid gap-1.5">
          <h3 className="font-medium">Other Licenses</h3>
          <ul className="flex flex-wrap gap-x-3 gap-y-1">
            {OTHER_LICENSES.map(({ name, url }) => (
              <li key={name}>
                <a href={url} target="_blank" rel="noopener noreferrer" className="link">
                  {name}
                </a>
              </li>
            ))}
          </ul>
        </section>
      </DialogContent>
    </Dialog>
  );
}
