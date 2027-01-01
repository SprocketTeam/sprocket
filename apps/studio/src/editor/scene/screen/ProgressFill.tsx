import { useEffect, useState } from "react";
import { cn } from "@sprocket/ui/lib/utils";

/** Time for a page's start scripts to set the value, so the bar appears there and only later changes animate. */
const SETTLE = 250;

export function ProgressFill({ share, color }: { share: number; color?: string }) {
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(true), SETTLE);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div
      className={cn("h-full rounded-full bg-zinc-900", settled && "transition-[width]")}
      style={{ width: `${share * 100}%`, background: color }}
    />
  );
}
