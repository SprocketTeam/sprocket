import { createRequest } from "../../extensions/requests.ts";
import { showPanel } from "../shell/dock/dock.ts";

/** Asks the Assets panel to show a page or scene, and maybe start renaming it. */
export const assetRequest = createRequest<{
  id: string;
  rename?: boolean;
  quiet?: boolean;
  seq: number;
} | null>(null);
let seq = 0;

export function revealInAssets(id: string, rename = false) {
  showPanel("assets");
  assetRequest.set({ id, rename, seq: ++seq });
}

/** Selects it in Assets without showing the panel or taking focus. */
export function selectInAssets(id: string) {
  assetRequest.set({ id, quiet: true, seq: ++seq });
}
