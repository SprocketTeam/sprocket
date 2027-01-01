import { Pages } from "@sprocket/ui/chrome/pages";
import type { ReactNode } from "react";
import { CardFrame, InSteps } from "../Card.tsx";

/** Cards that follow each other: only the card slides, and the page around it stays. */
export function CardSteps({
  step,
  focus,
  children,
}: {
  step: string;
  /** What takes the focus on a step without an `autoFocus`. */
  focus?: string;
  children: ReactNode;
}) {
  return (
    <CardFrame>
      {/* Room for the focus rings, which the slide would cut off. */}
      <Pages page={step} focus={focus} className="p-1" style={{ margin: "-0.25rem" }}>
        <InSteps value={true}>{children}</InSteps>
      </Pages>
    </CardFrame>
  );
}
