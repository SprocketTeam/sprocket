import { useEffect, useRef } from "react";
import { store } from "../../project/store.ts";
import { tickTime } from "./runner.ts";

const EVERY = 500;

/** Frames per second, the slowest frame and the slowest game step, updated twice a second. It
 * writes its text straight to the page, so measuring doesn't add renders of its own. */
export function PerfMeter() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let frame = 0;
    let last = performance.now();
    let since = last;
    let frames = 0;
    let slowest = 0;
    let step = 0;
    let ticks = tickTime.ticks;
    const loop = (now: number) => {
      // With Max FPS set, only the frames the game ran count.
      if (store.state.project.settings.maxFrameRate && ticks === tickTime.ticks) {
        frame = requestAnimationFrame(loop);
        return;
      }
      ticks = tickTime.ticks;
      slowest = Math.max(slowest, now - last);
      step = Math.max(step, tickTime.ms);
      last = now;
      frames++;
      if (now - since >= EVERY && ref.current) {
        const fps = Math.round((frames * 1000) / (now - since));
        ref.current.textContent = `${fps} FPS / ${slowest.toFixed(1)} ms frame / ${step.toFixed(1)} ms step`;
        since = now;
        frames = 0;
        slowest = 0;
        step = 0;
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <div
      ref={ref}
      className="pointer-events-none absolute top-2 left-2 z-20 rounded-md bg-black/70 px-2 py-1 font-mono text-[11px] text-white tabular-nums"
    >
      Measuring...
    </div>
  );
}
