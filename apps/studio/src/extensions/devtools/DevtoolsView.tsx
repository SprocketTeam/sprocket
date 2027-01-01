import { Tabs, TabsContent, TabsList, TabsTrigger } from "@sprocket/ui/chrome/tabs";
import type { DockviewPanelApi } from "dockview-react";
import { RiFileListLine, RiMessage2Line, RiPulseLine } from "@remixicon/react";
import { usePanelShown } from "../../editor/shell/panelShown.ts";
import { ContributedPanel } from "../ExtensionView.tsx";
import { EXTENSION_ICONS } from "../icons.ts";
import { Logs } from "./Logs.tsx";
import { Messages } from "./Messages.tsx";
import { Performance } from "./Performance.tsx";
import { LOGS, MESSAGES, PERFORMANCE, showDevtoolsTab, useDevtoolsTab } from "./tab.ts";
import { useDevtoolsPanels } from "./useDevtoolsPanels.ts";

export function DevtoolsView({ api }: { api?: DockviewPanelApi }) {
  const shown = usePanelShown(api);
  const panels = useDevtoolsPanels();
  const chosen = useDevtoolsTab();
  const own = chosen === PERFORMANCE || chosen === MESSAGES;
  const tab = own || panels.some((p) => p.tab === chosen) ? chosen : LOGS;
  return (
    <Tabs
      value={tab}
      onValueChange={(next) => showDevtoolsTab(String(next))}
      className="size-full min-h-0 gap-0"
    >
      <div className="shrink-0 overflow-x-auto overflow-y-hidden border-b px-2">
        <TabsList variant="line" className="h-8 gap-1">
          {panels.map(({ tab: value, panel }) => {
            const Icon = panel.icon && EXTENSION_ICONS[panel.icon];
            return (
              <TabsTrigger key={value} value={value} className="h-6 flex-none gap-1.5 px-2 text-xs">
                {Icon && <Icon className="size-3.5" />}
                {panel.title}
              </TabsTrigger>
            );
          })}
          <TabsTrigger value={PERFORMANCE} className="h-6 flex-none gap-1.5 px-2 text-xs">
            <RiPulseLine className="size-3.5" />
            Performance
          </TabsTrigger>
          <TabsTrigger value={LOGS} className="h-6 flex-none gap-1.5 px-2 text-xs">
            <RiFileListLine className="size-3.5" />
            Logs
          </TabsTrigger>
          <TabsTrigger value={MESSAGES} className="h-6 flex-none gap-1.5 px-2 text-xs">
            <RiMessage2Line className="size-3.5" />
            Messages
          </TabsTrigger>
        </TabsList>
      </div>
      {panels.map(({ tab: value, extension, panel }) => (
        <TabsContent key={value} value={value} className="min-h-0 flex-1">
          <ContributedPanel extension={extension.id} panel={panel.id} />
        </TabsContent>
      ))}
      <TabsContent value={PERFORMANCE} className="min-h-0 flex-1 overflow-auto p-4">
        <Performance />
      </TabsContent>
      <TabsContent value={LOGS} className="min-h-0 flex-1 overflow-auto p-4">
        <Logs />
      </TabsContent>
      <TabsContent value={MESSAGES} className="min-h-0 flex-1">
        <Messages shown={shown} />
      </TabsContent>
    </Tabs>
  );
}
