import { Callout } from "fumadocs-ui/components/callout";
import type { ReactNode } from "react";

/**
 * A section about something not built yet. Only `vp dev` shows it: the production build removes
 * it (planned.ts), so docs.sprocket.ethen.net says only what's true today.
 */
export function Planned({ title, children }: { title?: string; children: ReactNode }) {
  if (!import.meta.env.DEV) return null;
  return (
    <Callout type="idea" title={title ? `Planned: ${title}` : "Planned"}>
      {children}
    </Callout>
  );
}

/** The banner on a planned page, which only exists locally. */
export function PlannedPage() {
  return (
    <Callout type="idea" title="Planned">
      This isn't built yet. The page is a design for it and only shows on localhost: the production
      build leaves it out.
    </Callout>
  );
}
