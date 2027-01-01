import type { ButtonHTMLAttributes } from "react";

/** A plain button for the player's own bars, which leaves the studio's Button and its tooltip out of every page. */
export function PlayerButton({
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className={`inline-flex h-7 min-w-7 shrink-0 items-center justify-center rounded-md px-1.5 text-xs font-medium outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 [&_svg]:size-3.5 ${className}`}
      {...props}
    />
  );
}
