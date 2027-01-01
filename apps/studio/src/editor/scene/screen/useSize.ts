import { useLayoutEffect, useRef, useState } from "react";

export function useSize() {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  // Measured before the first paint: a fresh stage would otherwise draw once at full size.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const css = getComputedStyle(el);
    setSize({
      width: el.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight),
      height: el.clientHeight - parseFloat(css.paddingTop) - parseFloat(css.paddingBottom),
    });
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry!.contentRect;
      setSize({ width, height });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, size] as const;
}
