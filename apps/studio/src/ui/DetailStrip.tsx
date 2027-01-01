/** A highlighted item's description under a menu, always two lines tall so moving through the items never shifts the menu. */
export function DetailStrip({ children }: { children?: string | false }) {
  return (
    <div
      aria-live="polite"
      className="h-[calc(2lh+0.75rem)] shrink-0 border-t px-2.5 py-1.5 text-[11px]/snug text-muted-fg"
    >
      <p className="line-clamp-2">{children}</p>
    </div>
  );
}
