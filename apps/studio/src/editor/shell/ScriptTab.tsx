import { useSyncExternalStore } from "react";
import type {
  IDockviewDefaultTabProps,
  IDockviewPanel,
  IDockviewPanelHeaderProps,
} from "dockview-react";
import { RiCloseLine } from "@remixicon/react";
import { cn } from "@sprocket/ui/lib/utils";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuTrigger,
} from "@sprocket/ui/chrome/context-menu";
import { copyText } from "../../ui/copy.ts";
import { commandShortcut, COMMANDS } from "./commands.ts";
import { useStudio } from "../../project/store.ts";
import { findScript } from "../../project/model.ts";
import { useScriptUnsaved } from "../../project/savedScripts.ts";
import { useGuardUnsaved } from "./closeGuard.ts";
import { floatTab, pinScript, type ScriptParams } from "./dock/dock.ts";
import { hasCloseButton } from "./dock/lookup.ts";
import { pinnedByWorkspace } from "./dock/patches.ts";
import { pickedTabs, pickTab, tabsWith } from "./dock/pickedTabs.ts";
import { useWorkspaceLocked } from "./workspaces.ts";
import { dockGroup, popOut } from "./windows.ts";
import { useProblems, useQuestionProblem } from "./problems.ts";

function useTitle(api: IDockviewPanelHeaderProps["api"]) {
  return useSyncExternalStore(
    (listener) => {
      const sub = api.onDidTitleChange(listener);
      return () => sub.dispose();
    },
    () => api.title,
  );
}

/** A tab with a close button that turns into a dot while its script has unsaved changes. */
export function EditorTab({
  api,
  containerApi,
  hideClose: hideOwnClose,
  closeActionOverride,
  onPointerDown,
  onPointerUp,
  onPointerLeave,
  className,
  onClick,
  onDoubleClick,
}: IDockviewDefaultTabProps & {
  className?: string;
  onClick?: () => void;
  onDoubleClick?: () => void;
}) {
  const title = useTitle(api);
  const locked = useWorkspaceLocked();
  const hideClose = hideOwnClose || (locked && pinnedByWorkspace(api.id));
  const workspace = useStudio((s) => s.workspace);
  const script = useStudio((s) =>
    api.id.startsWith("script:") ? findScript(s.project, api.id.slice(7))?.script : undefined,
  );
  // Only a script's own changes since the last save mark its tab.
  const guarded = useGuardUnsaved(api.id);
  const unsaved = useScriptUnsaved(workspace, script) || guarded;
  const close = () => (closeActionOverride ? closeActionOverride() : api.close());
  const tabs = () => api.group.panels;
  const closeTabs = (keep: (index: number, at: number) => boolean) => {
    const all = tabs();
    const at = all.findIndex((p) => p.id === api.id);
    for (const [i, panel] of all.entries()) if (!keep(i, at)) panel.api.close();
  };
  const panel = containerApi.getPanel(api.id);
  const picked = pickedTabs.useValue();
  const count = tabs().length;
  const last = tabs().findIndex((p) => p.id === api.id) === count - 1;
  const closeShortcut = commandShortcut(COMMANDS.find((c) => c.id === "tab.close")!);
  return (
    <ContextMenu>
      <ContextMenuTrigger
        render={
          <div
            className={cn(
              "dv-default-tab",
              picked.length > 1 &&
                picked.includes(api.id) &&
                "before:pointer-events-none before:absolute before:inset-0 before:bg-primary/20",
              className,
            )}
            data-unsaved={unsaved || undefined}
            onPointerDown={onPointerDown}
            onPointerUp={(e) => {
              if (e.button === 1 && !hideClose) {
                e.preventDefault();
                close();
              }
              onPointerUp?.(e);
            }}
            onPointerLeave={onPointerLeave}
            onClick={(e) => {
              if (panel) pickTab(panel, e);
              onClick?.();
            }}
            onDoubleClick={onDoubleClick}
          />
        }
      >
        <span className="dv-default-tab-content">{title}</span>
        {api.id === "problems" && <ProblemCount />}
        {!hideClose && (unsaved || hasCloseButton(api.id)) && (
          <span className="dv-tab-end">
            {unsaved && (
              <span role="img" aria-label="Not saved" className="dv-tab-dot rounded-full" />
            )}
            {hasCloseButton(api.id) && (
              <button
                type="button"
                className="dv-default-tab-action"
                aria-label="Close"
                onPointerDown={(e) => e.preventDefault()}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  close();
                }}
              >
                <RiCloseLine />
              </button>
            )}
          </span>
        )}
      </ContextMenuTrigger>
      <ContextMenuContent className="min-w-52">
        <PickedClose panel={panel} />
        <ContextMenuItem
          disabledWhy={hideClose ? "This workspace keeps it open" : undefined}
          onClick={close}
        >
          Close
          {closeShortcut && <ContextMenuShortcut>{closeShortcut}</ContextMenuShortcut>}
        </ContextMenuItem>
        <ContextMenuItem
          disabledWhy={count < 2 ? "It's the only tab here" : undefined}
          onClick={() => closeTabs((i, at) => i === at)}
        >
          Close Others
        </ContextMenuItem>
        <ContextMenuItem
          disabledWhy={last ? "There are no tabs to the right" : undefined}
          onClick={() => closeTabs((i, at) => i <= at)}
        >
          Close to the Right
        </ContextMenuItem>
        <ContextMenuItem
          disabledWhy={hideClose ? "This workspace keeps it open" : undefined}
          onClick={() => closeTabs(() => false)}
        >
          Close All
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem
          disabledWhy={count < 2 ? "It's the only tab here" : undefined}
          onClick={() => api.moveTo({ group: api.group, position: "right" })}
        >
          Split Right
        </ContextMenuItem>
        <WindowItems api={api} containerApi={containerApi} />
        <ContextMenuSeparator />
        <ContextMenuItem onClick={() => title && copyText(title)}>Copy Name</ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}

/** Closes every picked tab, when this is one of several. */
function PickedClose({ panel }: { panel: IDockviewPanel | undefined }) {
  const tabs = panel ? tabsWith(panel) : [];
  if (tabs.length < 2) return null;
  return (
    <ContextMenuItem
      onClick={() => {
        pickedTabs.set([]);
        for (const tab of tabs) tab.api.close();
      }}
    >
      Close {tabs.length} Tabs
    </ContextMenuItem>
  );
}

// Read when the menu opens, since the tab doesn't re-render when its group floats or pops out.
function WindowItems({
  api,
  containerApi,
}: Pick<IDockviewDefaultTabProps, "api" | "containerApi">) {
  const panel = containerApi.getPanel(api.id);
  if (!panel) return null;
  const where = panel.group.api.location.type;
  return (
    <>
      {where === "grid" && (
        <ContextMenuItem onClick={() => floatTab(containerApi, panel)}>Float</ContextMenuItem>
      )}
      {where === "floating" && (
        <ContextMenuItem onClick={() => dockGroup(containerApi, panel.group)}>Dock</ContextMenuItem>
      )}
      {where === "popout" ? (
        <ContextMenuItem onClick={() => dockGroup(containerApi, panel.group)}>
          Move to Main Window
        </ContextMenuItem>
      ) : (
        <ContextMenuItem onClick={() => popOut(containerApi, panel)}>
          Move to New Window
        </ContextMenuItem>
      )}
    </>
  );
}

/** A script's tab: italic while it's transient, like a preview tab in VS Code. */
export function ScriptTab(props: IDockviewPanelHeaderProps<ScriptParams>) {
  const { scriptId, transient } = props.params;
  const pin = () => transient && pinScript(scriptId);
  return (
    <EditorTab {...props} className={cn(transient && "italic")} onClick={pin} onDoubleClick={pin} />
  );
}

function ProblemCount() {
  const count = useProblems().length + (useQuestionProblem() ? 1 : 0);
  if (!count) return null;
  return <span className="ml-1.5 text-warning tabular-nums">{count}</span>;
}
