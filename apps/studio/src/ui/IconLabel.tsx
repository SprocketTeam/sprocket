import type { ReactElement } from "react";
import { Hint } from "./Hint.tsx";

/** An icon standing in for a field's label in a tight toolbar; the hint gives its name. */
export function IconLabel({ label, icon }: { label: string; icon: ReactElement }) {
  return (
    <Hint label={label}>
      <span
        role="img"
        aria-label={label}
        className="flex shrink-0 items-center text-muted-fg hover:text-fg [&_svg]:size-3.5"
      >
        {icon}
      </span>
    </Hint>
  );
}
