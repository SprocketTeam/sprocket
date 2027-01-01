import { Empty, EmptyDescription } from "@sprocket/ui/chrome/empty";
import type { PanelContribution } from "@sprocket/lang";
import type { IDockviewPanelProps } from "dockview-react";
import { useEffect } from "react";
import { DevtoolsView } from "./devtools/DevtoolsView.tsx";
import { DEVTOOLS, DEVTOOLS_PANEL } from "./devtools/extension.ts";
import { sendPanelEvent } from "./host.ts";
import { useExtensions } from "./installed.ts";
import { PanelParts } from "./PanelParts.tsx";
import { TeamLinks } from "../links/rule.ts";
import { usePanelView } from "./panels.ts";

// The same panel can show twice (Devtools and Sprocket's devtools), so it closes with the last one.
const showing = new Map<string, number>();
// A panel that comes straight back never closed: React's strict mode mounts everything twice.
const closing = new Map<string, { declared: PanelContribution; close: () => void }>();

function opened(id: string, declared: PanelContribution) {
  const key = `${id}/${declared.id}`;
  const before = closing.get(key);
  closing.delete(key);
  // Declared anew: the extension's code was replaced, and the new code hasn't heard it's open.
  const stayed = before?.declared === declared;
  if (before && !stayed) before.close();
  const count = (showing.get(key) ?? 0) + 1;
  showing.set(key, count);
  if (count === 1 && !stayed) sendPanelEvent(id, declared.id, { kind: "open" });
  return () => {
    const left = showing.get(key)! - 1;
    showing.set(key, left);
    if (left) return;
    const gone = { declared, close: () => sendPanelEvent(id, declared.id, { kind: "close" }) };
    closing.set(key, gone);
    setTimeout(() => {
      if (closing.get(key) !== gone) return;
      closing.delete(key);
      gone.close();
    });
  };
}

export function ExtensionView({
  api,
  params,
}: IDockviewPanelProps<{ extension: string; panel: string }>) {
  const { extension, panel } = params;
  if (extension === DEVTOOLS && panel === DEVTOOLS_PANEL) return <DevtoolsPanel api={api} />;
  return <ContributedPanel extension={extension} panel={panel} />;
}

function DevtoolsPanel({ api }: Pick<IDockviewPanelProps, "api">) {
  const on = useExtensions().some((e) => e.id === DEVTOOLS && e.contributes.panels?.length);
  return on ? <DevtoolsView api={api} /> : <Off />;
}

const Off = () => (
  <Empty className="p-4">
    <EmptyDescription>
      This panel's extension is off or isn't allowed to show panels.
    </EmptyDescription>
  </Empty>
);

export function ContributedPanel({ extension: id, panel }: { extension: string; panel: string }) {
  const extension = useExtensions().find((e) => e.id === id);
  const declared = extension?.contributes.panels?.find((p) => p.id === panel);
  const view = usePanelView(id, panel);
  useEffect(() => {
    if (declared) return opened(id, declared);
  }, [declared, id]);
  if (!extension || !declared) return <Off />;
  const onAction = (action: string, label: string) =>
    sendPanelEvent(id, panel, { kind: "action", action, label });
  const body = view === undefined ? undefined : Array.isArray(view) ? view : view.body;
  const footer = view && !Array.isArray(view) ? (view.footer ?? []) : [];
  const side = declared.location !== undefined && declared.location !== "editor";
  return (
    <TeamLinks.Provider value={extension.builtIn === true}>
      <div className="flex size-full flex-col text-sm">
        <div className="min-h-0 flex-1 overflow-auto">
          <div
            className={
              side ? "grid min-w-0 content-start gap-3 p-4" : "grid max-w-2xl min-w-0 gap-3 p-4"
            }
          >
            {!side && <p className="text-xs text-muted-fg">From {extension.name}</p>}
            {body === undefined ? (
              <p className="text-muted-fg">Loading…</p>
            ) : body.length === 0 ? (
              <p className="text-muted-fg">Nothing to show</p>
            ) : (
              <PanelParts nodes={body} onAction={onAction} />
            )}
          </div>
        </div>
        {footer.length > 0 && (
          <footer className="flex shrink-0 flex-wrap items-center gap-2 border-t px-4 py-2 *:[a,button]:flex-1">
            <PanelParts nodes={footer} onAction={onAction} />
          </footer>
        )}
      </div>
    </TeamLinks.Provider>
  );
}
