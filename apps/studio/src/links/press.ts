import { currentSurfaces } from "../editor/shell/surfaces.ts";
import { createRequest } from "../extensions/requests.ts";
import { linkRule, planLink, retryLinkRule, type LinkPress } from "./rule.ts";

export type LinkNotice = Exclude<LinkPress, { kind: "part" }> & {
  /** The body of the window the link is in: a Game panel can have its own. */
  container: HTMLElement;
};

export const linkNotice = createRequest<LinkNotice | null>(null);

function showPart(from: HTMLElement, name: string) {
  // The same page can be drawn twice, in the Scene and the App view.
  const page = currentSurfaces().find((s) => s.contains(from)) ?? from.ownerDocument;
  page.querySelector(`[data-name="${CSS.escape(name)}"]`)?.scrollIntoView({ block: "start" });
}

export async function pressLink(from: HTMLElement, address: string, press: LinkPress) {
  if (press.kind === "part") return showPart(from, press.name);
  const container = from.ownerDocument.body;
  let next: LinkPress = press;
  if (press.kind === "unknown") {
    await retryLinkRule();
    const plan = planLink(address, linkRule(), location.origin);
    // Too late to open a tab without the browser blocking it, so the dialog has the link.
    next = plan.press ?? { kind: "ask", url: plan.href };
  }
  if (next.kind !== "part") linkNotice.set({ ...next, container });
}
