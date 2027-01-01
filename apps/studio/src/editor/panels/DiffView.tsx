import type { EditorView } from "@codemirror/view";
import { useEffect, useRef } from "react";
import type { DiffLine } from "../../project/changes.ts";
import { createDiffView, showDiff } from "../scene/codeView.ts";

export function DiffView({ lines, fill }: { lines: DiffLine[]; fill: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  useEffect(() => {
    const created = createDiffView(host.current!, "Changes (read-only)", fill);
    view.current = created;
    return () => {
      created.destroy();
      view.current = null;
    };
  }, [fill]);
  useEffect(() => {
    if (view.current) showDiff(view.current, lines);
  }, [lines, fill]);
  return <div ref={host} className={fill ? "size-full" : undefined} />;
}
