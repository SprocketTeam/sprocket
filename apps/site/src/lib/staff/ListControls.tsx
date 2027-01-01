import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Filters } from "#lib/home/Filters.tsx";
import { Pager } from "#lib/people/Pager.tsx";
import type { ListAsked, ListSearch } from "./views.ts";

/** Typing asks the server only after a pause. */
const PAUSE = 250;

/** One of staff's lists: what it shows, a search, how many there are, and its pages. All of it is in the address. */
export function StaffList<View extends string>({
  views,
  asked,
  total,
  size,
  noun,
  children,
}: {
  views: readonly { id: View; name: string }[];
  asked: ListAsked<View>;
  total: number;
  /** The most on one page. */
  size: number;
  noun: [one: string, many: string];
  children: ReactNode;
}) {
  const navigate = useNavigate();
  const { view, text, page } = asked;
  const [typed, setTyped] = useState(text);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  // Back and links change the search too, but never what someone is still typing.
  useEffect(() => {
    if (!timer.current) setTyped((now) => (now.trim() === text ? now : text));
  }, [text]);

  const searchFor = (view: View, text: string): ListSearch => ({
    view: view === views[0]!.id ? undefined : view,
    query: text.trim() || undefined,
  });
  const go = (search: ListSearch, replace = false) =>
    void navigate({ to: ".", search, replace, resetScroll: false });

  return (
    <div className="grid gap-4">
      <Filters
        options={[...views]}
        picked={view}
        onPick={(next) => {
          clearTimeout(timer.current);
          timer.current = undefined;
          go(searchFor(next, typed));
        }}
        search={typed}
        onSearch={(next) => {
          setTyped(next);
          clearTimeout(timer.current);
          timer.current = setTimeout(() => {
            timer.current = undefined;
            go(searchFor(view, next), true);
          }, PAUSE);
        }}
        label="Search"
      />
      <p role="status" className="text-sm text-muted-fg tabular-nums">
        {total.toLocaleString("en-US")} {total === 1 ? noun[0] : noun[1]}
      </p>
      {children}
      <Pager page={page} more={page * size < total} search={{ ...searchFor(view, text) }} />
    </div>
  );
}
