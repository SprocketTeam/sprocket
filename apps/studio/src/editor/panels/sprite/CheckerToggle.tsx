import { RiMoonLine, RiSunLine } from "@remixicon/react";
import { ToolbarButton } from "@sprocket/ui/chrome/toolbar";
import { setSetting } from "../../../settings.ts";
import { useColorScheme, useSchemeOf } from "../../../theme.ts";
import { Hint } from "../../../ui/Hint.tsx";

export function CheckerToggle() {
  const mode = useSchemeOf("paint.checker");
  const scheme = useColorScheme();
  const next = mode === "light" ? "dark" : "light";
  const label = next === "dark" ? "Dark Background" : "Light Background";
  return (
    <Hint label={label}>
      <ToolbarButton
        size="icon-sm"
        variant="ghost"
        aria-label={label}
        // Matching the theme again goes back to following it.
        onClick={() => setSetting("paint.checker", next === scheme ? "auto" : next)}
      >
        {mode === "light" ? <RiSunLine /> : <RiMoonLine />}
      </ToolbarButton>
    </Hint>
  );
}
