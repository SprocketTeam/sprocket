import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@sprocket/ui/chrome/dialog";
import { useStudio } from "../../project/store.ts";
import { useKept } from "../../ui/useKept.ts";
import { WaveformPlayer } from "../../ui/WaveformPlayer.tsx";
import { PreviewContent } from "./PeekPanel.tsx";
import { previewOf, quickLook } from "./preview.ts";

/** A look at a file without opening it, like Quick Look on a Mac: Space shows it, and Space or Escape closes it. */
export function QuickLook() {
  const target = quickLook.useValue();
  const shown = useKept(target);
  const project = useStudio((s) => s.project);
  const preview = previewOf(project, shown);
  const sound = preview?.kind === "audio" && shown;
  return (
    <Dialog open={!!target && !!preview} onOpenChange={(open) => !open && quickLook.set(null)}>
      <DialogContent
        className={sound ? "sm:max-w-md" : "sm:max-w-3xl"}
        onKeyDown={(e) => {
          // Buttons, and the sound's player, have their own use for it.
          if (e.key !== " " || (e.target instanceof Element && e.target.closest("button, audio")))
            return;
          e.preventDefault();
          quickLook.set(null);
        }}
      >
        <DialogHeader>
          <DialogTitle className="truncate pr-8">{preview?.name}</DialogTitle>
        </DialogHeader>
        {sound ? (
          <WaveformPlayer key={sound.id} id={sound.id} />
        ) : (
          preview && (
            <div
              tabIndex={0}
              autoFocus
              aria-label={preview.name}
              className="relative h-[60vh] overflow-auto rounded-md outline-none"
            >
              <PreviewContent key={shown?.id} preview={preview} />
            </div>
          )
        )}
      </DialogContent>
    </Dialog>
  );
}
