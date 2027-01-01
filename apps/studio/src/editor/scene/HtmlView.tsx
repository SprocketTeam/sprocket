import type { EditorView } from "@codemirror/view";
import { useLayoutEffect, useMemo, useRef } from "react";
import type { SceneNode } from "../../project/model.ts";
import { findAsset } from "../../project/assets.ts";
import { toHtml } from "../../project/html.ts";
import { expandTree } from "../../project/instances.ts";
import { editState } from "../../project/editState.ts";
import { store, useStudio } from "../../project/store.ts";
import { createHtmlView, showHtml } from "./htmlCode.ts";

export function HtmlView({ root }: { root: SceneNode | null }) {
  const live = useStudio((s) => editState(s).live ?? undefined);
  const clones = useStudio((s) => editState(s).clones);
  const selectedId = useStudio((s) => s.selectedId);
  const project = useStudio((s) => s.project);
  const lines = useMemo(
    () =>
      toHtml(
        expandTree(project, root).root,
        live ? (id) => live[id] : undefined,
        (id) => findAsset(project, id)?.name,
        clones,
      ),
    [root, live, project, clones],
  );
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  useLayoutEffect(() => {
    const created = createHtmlView(host.current!, (id) => store.select(id));
    view.current = created;
    return () => {
      created.destroy();
      view.current = null;
    };
  }, []);
  useLayoutEffect(() => {
    if (view.current) showHtml(view.current, lines, selectedId);
  }, [lines, selectedId]);
  return <div ref={host} className="size-full" />;
}
