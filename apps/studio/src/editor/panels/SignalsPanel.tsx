import { RiBroadcastLine } from "@remixicon/react";
import { Fragment } from "react";
import { Button } from "@sprocket/ui/chrome/button";
import { findNode, specOf } from "../../project/model.ts";
import { editedScene, store, useStudio } from "../../project/store.ts";
import { Hint } from "../../ui/Hint.tsx";
import { TypeName } from "../../ui/TypeName.tsx";
import { openScript } from "../shell/dock/dock.ts";

export function SignalsPanel() {
  const root = useStudio((s) => editedScene(s)?.root ?? null);
  const selectedId = useStudio((s) => s.selectedId);
  const node = findNode(root, selectedId);
  const spec = node ? specOf(node) : null;
  return (
    <div className="flex size-full flex-col text-sm">
      <header className="shrink-0 space-y-1 border-b px-3 py-2">
        <div className="flex min-w-0 items-center gap-2 font-medium">
          <RiBroadcastLine className="size-4 shrink-0" />
          Signals
        </div>
        <p className="text-xs text-muted-fg/80">Create logic that runs when node events do.</p>
      </header>
      <div className="min-h-0 flex-1 overflow-auto p-3">
        {!node || !spec ? (
          <p className="text-xs text-muted-fg">
            {root
              ? "Select a node to see its signals."
              : "Nothing to inspect yet. Create a node first."}
          </p>
        ) : spec.signals.length === 0 ? (
          <p className="text-xs text-muted-fg">{node.type} doesn't send any signals.</p>
        ) : (
          <ul className="space-y-2">
            {spec.signals.map((signal) => (
              <li key={signal.name} className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <div className="font-mono text-xs">
                    <span className="text-(--syntax-event)">{signal.name}</span>
                    <span className="text-muted-fg">(</span>
                    {signal.params.map((p, i) => (
                      <Fragment key={p.name}>
                        {i > 0 && <span className="text-muted-fg">, </span>}
                        <span>{p.name}: </span>
                        <TypeName type={p.type} ts className="text-muted-fg" />
                      </Fragment>
                    ))}
                    <span className="text-muted-fg">)</span>
                  </div>
                  <div className="text-xs text-muted-fg">{signal.doc}</div>
                </div>
                <Hint label={`Add a “when ${node.name} ${signal.name}” script`}>
                  <Button
                    variant="outline"
                    size="xs"
                    onClick={() => {
                      const scriptId = store.addHandler(node.id, {
                        kind: "signal",
                        node: node.name,
                        signal: signal.name,
                        params: signal.params,
                      });
                      if (scriptId) openScript(scriptId);
                    }}
                  >
                    Add
                  </Button>
                </Hint>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
