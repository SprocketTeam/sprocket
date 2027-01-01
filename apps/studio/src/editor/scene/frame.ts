import { createRequest } from "../../extensions/requests.ts";
import { revealScene } from "../shell/dock/dock.ts";

export interface FrameAsk {
  id: string;
  at: number;
}

/** Asks the Scene panel to center on a node, like Unity's Frame Selected (F). */
export const frameRequest = createRequest<FrameAsk | null>(null);

export function frameNode(id: string) {
  if (!id) return;
  revealScene();
  frameRequest.set({ id, at: performance.now() });
}
