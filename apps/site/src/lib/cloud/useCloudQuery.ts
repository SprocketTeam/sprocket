import { getRouteApi, useLocation } from "@tanstack/react-router";
import { useState } from "react";
import { readQuery, writeQuery, type CloudQuery } from "./kinds.ts";

const route = getRouteApi("/_site/dashboard/cloud");

/** What the search box has, which is also in the address. */
export function useCloudQuery() {
  const { query } = route.useSearch();
  const { kind, text: linked } = readQuery(query);
  const navigate = route.useNavigate();
  // Typing replaces the address, so this changes only when a link or Back does.
  const at = useLocation({ select: ({ state }) => state.__TSR_index });
  // The router answers a little later, which would move the caret.
  const [typed, setTyped] = useState({ at, text: linked });
  const text = typed.at === at ? typed.text : linked;
  const go = (next: CloudQuery) => {
    setTyped({ at, text: next.text });
    void navigate({ search: { query: writeQuery(next) }, replace: true, resetScroll: false });
  };
  return {
    kind,
    text,
    /** Someone can type `type:games` too. */
    type: (value: string) => {
      const next = readQuery(value);
      go({ kind: next.kind ?? kind, text: next.text });
    },
    everyKind: () => go({ text }),
  };
}

export type CloudSearch = ReturnType<typeof useCloudQuery>;
