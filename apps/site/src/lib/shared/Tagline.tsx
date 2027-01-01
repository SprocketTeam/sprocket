import { Button } from "@sprocket/ui/chrome/button";
import { cn } from "@sprocket/ui/lib/utils";
import { useLayoutEffect, useRef, useState } from "react";

/** Two lines of it, then More. */
export function Tagline({ text }: { text: string }) {
  const line = useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);
  useLayoutEffect(() => {
    const element = line.current;
    if (!element || open) return;
    const measure = () => setLong(element.scrollHeight > element.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [open]);
  return (
    <div className="grid max-w-[75ch] justify-items-start">
      <p ref={line} className={cn("wrap-anywhere", !open && "line-clamp-2")}>
        {text}
      </p>
      {(long || open) && (
        <Button
          variant="link"
          className="h-auto p-0"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {open ? "Less" : "More"}
        </Button>
      )}
    </div>
  );
}
