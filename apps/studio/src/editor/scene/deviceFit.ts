import { useEffect, useState, type RefObject } from "react";
import { appDevice, DEVICES, fitScale } from "./devices.ts";

/** The picked device's size, scaled down to fit the panel. Responsive has none. */
export function useDeviceFit(panel: RefObject<HTMLElement | null>, on: boolean) {
  const { size } = DEVICES[appDevice.useValue()];
  const [room, setRoom] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const el = panel.current;
    if (!size || !on || !el) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry!.contentRect;
      setRoom({ width, height });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [panel, size, on]);
  if (!on || !size) return { size: null, scale: 1, style: undefined };
  const scale = fitScale(size, room);
  return { size, scale, style: { ...size, zoom: scale } };
}
