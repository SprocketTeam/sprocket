import { evaluateWhen, useContextVersion } from "../context.ts";
import { useExtensions } from "../installed.ts";
import { tabOf } from "./tab.ts";

/** Every extension's panels with the location `devtools`, as tabs. */
export function useDevtoolsPanels() {
  useContextVersion();
  return useExtensions().flatMap((extension) =>
    (extension.contributes.panels ?? [])
      .filter((panel) => panel.location === "devtools" && evaluateWhen(extension.id, panel.when))
      .map((panel) => ({ tab: tabOf(extension.id, panel.id), extension, panel })),
  );
}
