import {
  RiBookOpenLine,
  RiBugLine,
  RiPlugLine,
  RiDashboardLine,
  RiDatabase2Line,
  RiNotification3Line,
  RiPauseLine,
  RiPlayLine,
  RiPuzzle2Line,
  RiPulseLine,
  RiRefreshLine,
  RiSmartphoneLine,
  RiWrenchLine,
} from "@remixicon/react";
import type { DevtoolsPanelProps } from "@tanstack/devtools-utils/react";
import { Button } from "@sprocket/ui/chrome/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@sprocket/ui/chrome/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@sprocket/ui/chrome/tabs";
import { useState, type ComponentType } from "react";
import { setLoadsForever, useLoadsForever } from "../loading.ts";
import { useStudio } from "../project/store.ts";
import { BlocksTab } from "./tabs/BlocksTab.tsx";
import { WorkspaceTab } from "./tabs/WorkspaceTab.tsx";
import { ErrorsTab } from "./tabs/ErrorsTab.tsx";
import { ExtensionsTab } from "./tabs/ExtensionsTab.tsx";
import { NotificationsTab } from "./tabs/NotificationsTab.tsx";
import { OverviewTab } from "./tabs/OverviewTab.tsx";
import { SessionTab } from "./tabs/SessionTab.tsx";
import { StorageTab } from "./tabs/StorageTab.tsx";
import { Hint } from "../ui/Hint.tsx";
import { DevtoolsBoundary } from "./DevtoolsBoundary.tsx";
import { setUpdatesPaused, useUpdates } from "./updates.ts";

const TABS: {
  id: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  Panel: ComponentType;
}[] = [
  { id: "overview", label: "Overview", icon: RiDashboardLine, Panel: OverviewTab },
  { id: "session", label: "Session", icon: RiPulseLine, Panel: SessionTab },
  { id: "blocks", label: "Blocks", icon: RiPuzzle2Line, Panel: BlocksTab },
  { id: "workspace", label: "Workspace", icon: RiBookOpenLine, Panel: WorkspaceTab },
  { id: "storage", label: "Storage", icon: RiDatabase2Line, Panel: StorageTab },
  { id: "errors", label: "Errors", icon: RiBugLine, Panel: ErrorsTab },
  {
    id: "notifications",
    label: "Notifications",
    icon: RiNotification3Line,
    Panel: NotificationsTab,
  },
  { id: "extensions", label: "Extensions", icon: RiPlugLine, Panel: ExtensionsTab },
];

const TAB_KEY = "sprocket:dev:tab";

const knownTab = (id: string | null) => TABS.find((t) => t.id === id)?.id ?? "overview";

export function SprocketDevtoolsPanel(_props: DevtoolsPanelProps) {
  const [tab, setTab] = useState(() => {
    try {
      return knownTab(localStorage.getItem(TAB_KEY));
    } catch {
      return "overview";
    }
  });
  const choose = (next: string) => {
    setTab(next);
    try {
      localStorage.setItem(TAB_KEY, next);
    } catch {
      // Remembering the tab is a convenience.
    }
  };
  return (
    <Tabs
      value={tab}
      onValueChange={(v) => choose(String(v))}
      className="dark @container h-full min-h-0 gap-0 overflow-hidden bg-background font-sans text-fg"
    >
      <DevtoolsBoundary name="Header">
        <Header tab={tab} choose={choose} />
      </DevtoolsBoundary>
      {TABS.map(({ id, label, Panel }) => (
        <TabsContent key={id} value={id} className="min-h-0 flex-1 overflow-auto p-4">
          <DevtoolsBoundary name={label}>
            <Panel />
          </DevtoolsBoundary>
        </TabsContent>
      ))}
    </Tabs>
  );
}

/** The tabs are in the middle: with names, then only icons, then as a list in place of the heading. */
function Header({ tab, choose }: { tab: string; choose: (tab: string) => void }) {
  const name = useStudio((s) => s.project.name);
  const forever = useLoadsForever();
  const updates = useUpdates();
  return (
    <header className="grid h-10 shrink-0 grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 border-b px-3 @xl:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
      <div className="flex min-w-0 items-center gap-2">
        <RiWrenchLine className="size-4 shrink-0" aria-hidden />
        <h2 className="text-sm font-semibold @max-xl:sr-only">Sprocket</h2>
        <Select value={tab} onValueChange={(id) => id !== null && choose(id)}>
          <SelectTrigger size="sm" aria-label="Tab" className="min-w-0 @xl:hidden">
            <SelectValue>{(id: string) => TABS.find((t) => t.id === id)?.label}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {TABS.map(({ id, label, icon: Icon }) => (
              <SelectItem key={id} value={id}>
                <Icon />
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className="hidden truncate text-xs text-muted-fg @3xl:inline">{name}</span>
      </div>
      <TabsList variant="line" aria-label="Tabs" className="h-9 gap-1 @max-xl:hidden">
        {TABS.map(({ id, label, icon: Icon }) => (
          <Hint key={id} label={label} side="bottom">
            <TabsTrigger value={id} aria-label={label} className="h-7 flex-none gap-1.5 px-2">
              <Icon className="size-3.5" />
              <span className="hidden @5xl:inline">{label}</span>
            </TabsTrigger>
          </Hint>
        ))}
      </TabsList>
      <div className="col-start-3 flex items-center justify-end gap-1">
        {forever && (
          <Button size="xs" variant="outline" onClick={() => setLoadsForever(false)}>
            Stop Loading Forever
          </Button>
        )}
        <Button
          size="icon-sm"
          variant="ghost"
          tooltip="Open in a phone-sized window"
          tooltipSide="bottom"
          onClick={() => window.open(location.href, "sprocket-phone", "popup,width=390,height=844")}
        >
          <RiSmartphoneLine />
        </Button>
        <Button
          size="icon-sm"
          variant={updates.paused ? "secondary" : "ghost"}
          tooltip={updates.paused ? "Resume updates" : "Pause updates"}
          tooltipSide="bottom"
          aria-pressed={updates.paused}
          onClick={() => setUpdatesPaused(!updates.paused)}
        >
          {updates.paused ? <RiPlayLine /> : <RiPauseLine />}
        </Button>
        <Button
          size="icon-sm"
          variant="ghost"
          tooltip="Reload"
          tooltipSide="bottom"
          onClick={() => location.reload()}
        >
          <RiRefreshLine />
        </Button>
      </div>
    </header>
  );
}
