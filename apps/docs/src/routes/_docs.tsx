import { createFileRoute, Outlet } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { useFumadocsLoader } from "fumadocs-core/source/client";
import { DocsLayout } from "fumadocs-ui/layouts/docs";
import { ThemeSwitchWithAccount } from "../components/account.tsx";
import { JumpHighlight } from "../components/jump-highlight.tsx";
import { SidebarFolder, SidebarPage } from "../components/sidebar-folder.tsx";
import { SidebarShortcut } from "../components/sidebar-shortcut.tsx";
import { AccountProvider } from "../lib/account.tsx";
import { baseOptions } from "../lib/layout.shared.tsx";
import { source } from "../lib/source.ts";

export const Route = createFileRoute("/_docs")({
  component: Layout,
  loader: () => pageTree(),
  // The page tree is the same for every page.
  staleTime: Infinity,
});

const pageTree = createServerFn({ method: "GET" }).handler(async () => ({
  pageTree: await source.serializePageTree(source.getPageTree()),
}));

function Layout() {
  const { pageTree } = useFumadocsLoader(Route.useLoaderData());
  return (
    <AccountProvider>
      <DocsLayout
        {...baseOptions()}
        tree={pageTree}
        sidebar={{ components: { Folder: SidebarFolder, Item: SidebarPage } }}
        slots={{ themeSwitch: ThemeSwitchWithAccount }}
      >
        <SidebarShortcut />
        <JumpHighlight />
        <Outlet />
      </DocsLayout>
    </AccountProvider>
  );
}
