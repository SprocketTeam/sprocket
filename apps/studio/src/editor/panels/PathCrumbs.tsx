import { Fragment } from "react";
import { Hint } from "../../ui/Hint.tsx";
import type { Crumb } from "./crumbs.ts";

/** Where a file is, at the top of its tab. Each part shows itself in Assets. */
export function PathCrumbs({ crumbs }: { crumbs: Crumb[] }) {
  return crumbs.map(({ name, label, go }, i) => (
    <Fragment key={i}>
      {i > 0 && <span aria-hidden>/</span>}
      {go ? (
        <Hint label={label}>
          <button
            type="button"
            className="truncate rounded-sm outline-none hover:text-fg focus-visible:ring-1 focus-visible:ring-ring"
            onClick={go}
          >
            {name}
          </button>
        </Hint>
      ) : (
        <span className="truncate">{name}</span>
      )}
    </Fragment>
  ));
}
