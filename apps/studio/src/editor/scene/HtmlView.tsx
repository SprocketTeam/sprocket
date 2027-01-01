import { useMemo } from "react";
import { cn } from "@sprocket/ui/lib/utils";
import type { SceneNode } from "../../project/model.ts";
import { findAsset } from "../../project/assets.ts";
import { toHtml } from "../../project/html.ts";
import { expandTree } from "../../project/instances.ts";
import { editState } from "../../project/editState.ts";
import { store, useStudio } from "../../project/store.ts";

const KIND = {
  tag: "tok-control",
  attr: "tok-variable",
  value: "tok-literal",
  text: "",
  comment: "tok-comment",
} as const;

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
  return (
    <div
      className="size-full overflow-auto bg-background pt-9 pb-2 font-mono text-[12px] leading-5"
      aria-label="HTML view (read-only)"
    >
      {lines.length === 0 && (
        <p className="px-3 font-sans text-xs text-muted-fg">Nothing on the page yet.</p>
      )}
      {lines.map((line, i) => (
        <div
          key={i}
          onClick={(e) => {
            const part = (e.target as Element).closest<HTMLElement>("[data-part]")?.dataset.part;
            const id = part ?? line.nodeId;
            if (id) store.select(id);
          }}
          className={cn(
            "flex cursor-interactive whitespace-pre hover:bg-accent/60",
            line.nodeId === selectedId && "bg-accent",
          )}
        >
          <span className="w-10 shrink-0 pr-3 text-right text-muted-fg select-none">{i + 1}</span>
          <code style={{ paddingLeft: `${line.depth * 2}ch` }}>
            {line.tokens.map((t, j) =>
              (t.kind && KIND[t.kind]) || t.nodeId ? (
                <span
                  key={j}
                  data-part={t.nodeId}
                  className={cn(
                    t.kind && KIND[t.kind],
                    t.nodeId && t.nodeId === selectedId && "bg-accent",
                  )}
                >
                  {t.text}
                </span>
              ) : (
                t.text
              ),
            )}
          </code>
        </div>
      ))}
    </div>
  );
}
