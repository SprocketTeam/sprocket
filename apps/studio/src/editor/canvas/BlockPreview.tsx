import { cn } from "@sprocket/ui/lib/utils";
import { useLayoutEffect, useRef } from "react";

export function BlockPreview({
  svg,
  fit = true,
  className,
}: {
  svg: SVGSVGElement;
  /** Shrinks it to the space it has. */
  fit?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const clone = svg.cloneNode(true) as SVGSVGElement;
    // Inline, so icon sizing rules in menus (svg size-3.5) can't shrink the picture.
    clone.style.width = `${clone.getAttribute("width")}px`;
    clone.style.height = "auto";
    clone.style.maxWidth = fit ? "100%" : "none";
    ref.current?.replaceChildren(clone);
  }, [svg, fit]);
  return <span ref={ref} aria-hidden className={cn("pointer-events-none block", className)} />;
}
