import { lazy, Suspense, type ReactNode } from "react";
import { useIdle } from "./useIdle.ts";

const PersonCard = lazy(() =>
  import("./people/PersonCard.tsx").then(({ PersonCard }) => ({ default: PersonCard })),
);

const ID = "content";

/** Goes first on a page, over its header or sidebar. */
export function SkipLink() {
  return (
    <a
      href={`#${ID}`}
      // The router would keep `#content` in the address.
      onClick={(event) => {
        event.preventDefault();
        document.getElementById(ID)?.focus();
      }}
      className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-1.5 focus:text-sm focus:font-medium focus:text-primary-fg"
    >
      Skip to content
    </a>
  );
}

/** Where the skip link goes: what's under the header, which is a page's `main`. */
export function Content({ children }: { children: ReactNode }) {
  const idle = useIdle();
  return (
    <div id={ID} tabIndex={-1} className="flex min-w-0 flex-1 scroll-mt-14 flex-col outline-none">
      {children}
      {idle && (
        <Suspense>
          <PersonCard />
        </Suspense>
      )}
    </div>
  );
}
