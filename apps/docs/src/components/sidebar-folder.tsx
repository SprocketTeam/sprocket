import { cn } from "@sprocket/ui/lib/utils";
import {
  SidebarFolder as Folder,
  SidebarFolderContent,
  SidebarFolderLink,
  SidebarFolderTrigger,
  SidebarItem as Item,
  useFolderDepth,
} from "fumadocs-ui/components/sidebar/base";
import { useTreePath } from "fumadocs-ui/contexts/tree";
import { usePathname } from "fumadocs-core/framework";
import type * as PageTree from "fumadocs-core/page-tree";
import type { ReactNode } from "react";
import { pageSource } from "../lib/edit.ts";

const ITEM =
  "relative flex items-center gap-2 rounded-lg p-2 text-start wrap-anywhere text-fd-muted-foreground transition-colors hover:bg-fd-accent/50 hover:text-fd-accent-foreground data-[active=true]:bg-fd-primary/10 data-[active=true]:text-fd-primary [&>span]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0";
const NESTED =
  "data-[active=true]:before:absolute data-[active=true]:before:inset-y-2.5 data-[active=true]:before:inset-s-2.5 data-[active=true]:before:w-px data-[active=true]:before:bg-fd-primary";

const ROW =
  "flex w-full items-center gap-2 rounded-lg p-2 text-start font-medium text-fd-muted-foreground transition-colors hover:bg-fd-accent/50 hover:text-fd-accent-foreground data-[active=true]:bg-fd-primary/10 data-[active=true]:text-fd-primary [&>span]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0";

/** Fumadocs' folder leaves every one you visited open. This one closes when you go to another. */
export function SidebarFolder({ item, children }: { item: PageTree.Folder; children: ReactNode }) {
  const active = useTreePath().includes(item);
  const here = usePathname().replace(/\/$/, "") === item.index?.url;
  return (
    <Folder key={String(active)} active={active} defaultOpen={item.defaultOpen}>
      {item.index ? (
        <SidebarFolderLink
          href={item.index.url}
          active={here}
          className={ROW}
          data-tsd-source={pageSource(item.index.$ref)}
        >
          {item.name}
        </SidebarFolderLink>
      ) : (
        <SidebarFolderTrigger className={ROW}>{item.name}</SidebarFolderTrigger>
      )}
      <SidebarFolderContent className="relative flex flex-col gap-0.5 pt-0.5 before:absolute before:inset-y-1 before:inset-s-2.5 before:w-px before:bg-fd-border">
        {children}
      </SidebarFolderContent>
    </Folder>
  );
}

/** Fumadocs' row, with the page's file for the source inspector, which sees only elements that name one. */
export function SidebarPage({ item }: { item: PageTree.Item }) {
  const depth = useFolderDepth();
  const here = usePathname().replace(/\/$/, "") === item.url.replace(/\/$/, "");
  return (
    <Item
      href={item.url}
      external={item.external}
      active={here}
      icon={item.icon}
      className={cn(ITEM, depth > 0 && NESTED)}
      style={{ paddingInlineStart: `calc(${2 + 3 * depth} * var(--spacing))` }}
      data-tsd-source={pageSource(item.$ref)}
    >
      {item.name}
    </Item>
  );
}
