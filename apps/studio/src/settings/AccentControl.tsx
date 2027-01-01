import { hintFor } from "@sprocket/ui/lib/hint-for";
import { RiCheckLine } from "@remixicon/react";
import { cn } from "@sprocket/ui/lib/utils";
import { setSetting, useSetting, useSettingLock } from "../settings.ts";
import { useSavedKind } from "../theme.ts";
import { Hint } from "../ui/Hint.tsx";
import { ACCENTS, accentColor, onAccent } from "./themes.ts";

// macOS's Multicolor swatch: every accent around the circle.
const multicolor = (scheme: "light" | "dark") =>
  `conic-gradient(${ACCENTS.flatMap((a) => ("light" in a ? [a[scheme]] : [])).join(", ")}, ${accentColor("blue", scheme)})`;

export function AccentControl({ id }: { id: string }) {
  const chosen = useSetting("appearance.accent");
  const lock = useSettingLock("appearance.accent");
  const scheme = useSavedKind();
  return (
    <div
      id={id}
      role="group"
      aria-label="Accent Color"
      {...hintFor(lock?.why)}
      className={cn("mt-2 flex flex-wrap gap-2", lock && "opacity-50")}
    >
      {ACCENTS.map((accent) => {
        const color = accentColor(accent.id, scheme);
        const on = accent.id === chosen;
        return (
          <Hint key={accent.id} label={accent.label}>
            <button
              type="button"
              aria-label={accent.label}
              aria-pressed={on}
              disabled={!!lock}
              onClick={() => setSetting("appearance.accent", accent.id)}
              style={{
                background: color ?? multicolor(scheme),
                color: onAccent(accent.id),
              }}
              className={cn(
                "grid size-6 place-items-center rounded-full inset-ring inset-ring-fg/15 outline-none transition-shadow duration-(--motion-enter) focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                on && "ring-2 ring-fg/25 ring-offset-2 ring-offset-background",
              )}
            >
              {on && <RiCheckLine className="size-3.5 drop-shadow-sm" />}
            </button>
          </Hint>
        );
      })}
    </div>
  );
}
