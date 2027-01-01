import { RiFullscreenExitLine, RiFullscreenLine } from "@remixicon/react";
import { useEffect } from "react";
import type { AppDetails } from "../project/appDetails.ts";
import { PlayerButton } from "./PlayerButton.tsx";
import { useFullscreen } from "./useFullscreen.ts";

type Orientation = AppDetails["orientation"];

async function enter(orientation: Orientation) {
  await document.documentElement.requestFullscreen();
  // Only phones turn, and only some browsers let a page ask.
  const screenTurn = screen.orientation as ScreenOrientation & {
    lock?: (to: Orientation) => Promise<void>;
  };
  if (orientation !== "any") await screenTurn?.lock?.(orientation);
}

const toggle = (full: boolean, orientation: Orientation) =>
  void (full ? document.exitFullscreen() : enter(orientation)).catch(() => {});

/** The button in an embed's bar. */
export function Fullscreen({ orientation = "any" }: { orientation?: Orientation }) {
  const full = useFullscreen();
  if (!document.fullscreenEnabled) return null;
  const label = full ? "Exit Fullscreen" : "Fullscreen";
  return (
    <PlayerButton aria-label={label} title={label} onClick={() => toggle(full, orientation)}>
      {full ? <RiFullscreenExitLine /> : <RiFullscreenLine />}
    </PlayerButton>
  );
}

/** What the project's `fullscreen` setting adds to an exported page. */
export function PageFullscreen({ details }: { details: AppDetails }) {
  const { fullscreen, orientation } = details;
  const full = useFullscreen();
  useEffect(() => {
    if (fullscreen !== "start" || !document.fullscreenEnabled) return;
    const go = () => {
      window.removeEventListener("pointerup", go);
      window.removeEventListener("keydown", go);
      if (!document.fullscreenElement) toggle(false, orientation);
    };
    window.addEventListener("pointerup", go);
    window.addEventListener("keydown", go);
    return () => {
      window.removeEventListener("pointerup", go);
      window.removeEventListener("keydown", go);
    };
  }, [fullscreen, orientation]);
  if (fullscreen === "off" || full) return null;
  return (
    <div className="dark fixed right-2 bottom-2 z-50 rounded-md bg-background/60 text-fg opacity-70 focus-within:opacity-100 hover:opacity-100">
      <Fullscreen orientation={orientation} />
    </div>
  );
}
