import { RiPauseFill, RiPlayFill } from "@remixicon/react";
import { cn } from "@sprocket/ui/lib/utils";
import { Button } from "@sprocket/ui/chrome/button";
import { useStudio } from "../project/store.ts";
import { Hint } from "./Hint.tsx";
import { playSound, stopSound, useSoundPlaying } from "./soundPreview.ts";

/** Plays or stops a sound asset; only one preview plays at a time. */
export function SoundPreviewButton({
  id,
  className,
  size = "icon-xs",
  play = "Play",
}: {
  id: string;
  className?: string;
  size?: "icon-xs" | "icon-sm";
  /** What starting it is called, like Preview in a sound field. */
  play?: string;
}) {
  const workspace = useStudio((s) => s.workspace);
  const playing = useSoundPlaying(id);
  const label = playing ? "Stop" : play;
  return (
    <Hint label={label} side="top">
      <Button
        type="button"
        variant="ghost"
        size={size}
        aria-label={label}
        data-playing={playing}
        draggable={false}
        className={cn("shrink-0 data-[playing=true]:opacity-100", className)}
        onClick={(e) => {
          e.stopPropagation();
          if (playing) stopSound();
          else void playSound(workspace, id);
        }}
        onDoubleClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
      >
        {playing ? <RiPauseFill /> : <RiPlayFill />}
      </Button>
    </Hint>
  );
}
