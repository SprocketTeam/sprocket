import { SidebarProvider, SidebarTrigger, useSidebar } from "@sprocket/ui/chrome/sidebar";
import { Toaster } from "@sprocket/ui/chrome/toast";
import { useEffect, type ReactNode } from "react";
import { Content, SkipLink } from "#lib/Content.tsx";
import { Bell } from "#lib/people/Bell.tsx";
import { useSite } from "#lib/site.ts";

/** A dashboard: its sidebar, and a bar with Search (ADR 0105). */
export function DashboardShell({
  sidebarOpen,
  sidebar,
  search,
  actions,
  children,
}: {
  sidebarOpen: boolean;
  sidebar: ReactNode;
  search: ReactNode;
  /** At the end of the bar. */
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <SidebarProvider defaultOpen={sidebarOpen} data-dashboard="">
      <SkipLink />
      {sidebar}
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar search={search} actions={actions} />
        <Content>{children}</Content>
      </div>
      <Toaster />
    </SidebarProvider>
  );
}

function TopBar({ search, actions }: { search: ReactNode; actions?: ReactNode }) {
  const { account } = useSite();
  const { isMobile, open, openMobile, toggleSidebar } = useSidebar();
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      // Option changes what S types on a Mac, so this looks at the key itself.
      if (event.code !== "KeyS" || !event.altKey || event.shiftKey) return;
      if (!event.metaKey && !event.ctrlKey) return;
      event.preventDefault();
      toggleSidebar();
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, [toggleSidebar]);
  return (
    <header className="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-2 border-b bg-background px-6">
      <div className="flex flex-1">
        <SidebarTrigger
          size="icon-lg"
          aria-expanded={isMobile ? openMobile : open}
          // It's expanded most of the time, and shouldn't look pressed.
          className="-ml-2 aria-expanded:not-hover:bg-transparent"
        />
      </div>
      {search}
      <div className="flex flex-1 items-center justify-end gap-2">
        {account && <Bell account={account} />}
        {actions}
      </div>
    </header>
  );
}
