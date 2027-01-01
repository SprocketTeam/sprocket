import { RiImportLine, RiPuzzle2Line, RiSearchLine } from "@remixicon/react";
import { cn } from "@sprocket/ui/lib/utils";
import { findExtension, trustOf, type Extension } from "@sprocket/lang";
import { useState } from "react";
import { Badge } from "@sprocket/ui/chrome/badge";
import { Button } from "@sprocket/ui/chrome/button";
import {
  ContextMenu,
  ContextMenuCheckboxItem,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@sprocket/ui/chrome/context-menu";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@sprocket/ui/chrome/dropdown-menu";
import { Empty, EmptyDescription } from "@sprocket/ui/chrome/empty";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@sprocket/ui/chrome/input-group";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@sprocket/ui/chrome/sidebar";
import { setWatching, useWatching } from "../../extensions/devLoop.ts";
import {
  catalogEntry,
  isListed,
  OUTSIDE_OFF,
  reloadable,
  setDisabled,
  sourceOf,
  uninstall,
  useCatalog,
  useGrants,
  type CatalogEntry,
} from "../../extensions/installed.ts";
import {
  ALWAYS_ON,
  installMissing,
  neededFor,
  noAutoUpdate,
  reloadExtension,
  removeConfirm,
  removeFromProject,
  uninstallConfirm,
  updateExtension,
} from "../../extensions/manage.ts";
import { PublisherName } from "../../extensions/PublisherName.tsx";
import { addRequest, importRequest } from "../../extensions/requests.ts";
import { isFromStore, setInstalled, useInstalled } from "../../extensions/store.ts";
import { blocksFrom } from "../../extensions/uses.ts";
import { useStudio } from "../../project/store.ts";
import { activePanel, openExtension } from "../shell/dock/dock.ts";
import { SideViewFrame } from "../panels/hierarchy/ScenePanel.tsx";
import { SideSections } from "./SideSections.tsx";
import { ConfirmDialog } from "../../ui/ConfirmDialog.tsx";
import { copyText } from "../../ui/copy.ts";
import { CommandMenuItem } from "../../ui/CommandMenuItem.tsx";
import { Hint, PointerHint } from "../../ui/Hint.tsx";
import { useKept } from "../../ui/useKept.ts";
import { useSetting } from "../../settings.ts";

export function ExtensionsView() {
  const all = useCatalog().filter(isListed);
  const added = useStudio((s) => s.project.extensions) ?? [];
  const sources = useStudio((s) => s.project.extensionSources);
  const isHere = useInstalled();
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const shown = all.filter(({ extension: e }) =>
    [e.name, e.publisher, e.description].some((text) => text.toLowerCase().includes(q)),
  );
  const store = shown.filter((e) => !added.includes(e.extension.id) && !isHere(e.extension.id));
  const missing = added.filter(
    (id) => !findExtension(id) && !catalogEntry(id) && id.toLowerCase().includes(q),
  );
  const list = (items: CatalogEntry[], empty: string, gone: string[] = []) =>
    items.length || gone.length ? (
      <SidebarMenu className="px-1 pb-2">
        {gone.map((id) => (
          <MissingItem key={id} id={id} source={sourceOf(id) ?? sources?.[id]} />
        ))}
        {items.map((entry) => (
          <ExtensionItem
            key={entry.extension.id}
            entry={entry}
            added={added.includes(entry.extension.id)}
          />
        ))}
      </SidebarMenu>
    ) : (
      <Empty className="p-3">
        <EmptyDescription>{empty}</EmptyDescription>
      </Empty>
    );
  return (
    <SideViewFrame>
      <div className="px-3 pb-2">
        <InputGroup className="h-7">
          <InputGroupInput
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search extensions"
            aria-label="Search extensions"
            className="text-xs"
          />
          <InputGroupAddon>
            <RiSearchLine />
          </InputGroupAddon>
          <InputGroupAddon align="inline-end">
            <ImportMenu />
          </InputGroupAddon>
        </InputGroup>
      </div>
      <SideSections
        id="extensions"
        sections={[
          {
            id: "project",
            title: "In this project",
            children: list(
              shown.filter((e) => added.includes(e.extension.id)),
              q ? "No matches" : "No extensions",
              missing,
            ),
          },
          {
            id: "available",
            title: "Installed",
            children: list(
              shown.filter((e) => !added.includes(e.extension.id) && isHere(e.extension.id)),
              q ? "No matches" : "No extensions",
            ),
          },
          ...(q && store.length
            ? [{ id: "store", title: "Not installed", children: list(store, "") }]
            : []),
        ]}
      />
    </SideViewFrame>
  );
}

function ImportMenu() {
  const outside = useSetting("extensions.allowOutside");
  if (!outside)
    return (
      <Hint label="Import extension">
        <InputGroupButton
          size="icon-xs"
          aria-label="Import extension"
          onClick={() => importRequest.set("file")}
        >
          <RiImportLine />
        </InputGroupButton>
      </Hint>
    );
  return (
    <DropdownMenu>
      <Hint label="Import extension">
        <DropdownMenuTrigger
          render={<InputGroupButton size="icon-xs" aria-label="Import extension" />}
        >
          <RiImportLine />
        </DropdownMenuTrigger>
      </Hint>
      <DropdownMenuContent align="end" className="w-40">
        <CommandMenuItem dropdown id="ext.import" title="From File…" />
        <CommandMenuItem dropdown id="ext.importUrl" title="From URL…" />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function ExtensionIcon({
  extension,
  size = "sm",
}: {
  extension: Extension;
  size?: "sm" | "lg";
}) {
  const tinted = useSetting("appearance.accent") !== "multicolor";
  return (
    <span
      aria-hidden
      className={cn(
        "flex shrink-0 items-center justify-center",
        size === "lg" ? "size-16 rounded-xl" : "size-8 rounded-md",
        tinted ? "bg-tint text-tint-fg" : "text-white",
      )}
      style={tinted ? undefined : { background: extension.color ?? iconColor(extension) }}
    >
      <RiPuzzle2Line className={size === "lg" ? "size-8" : "size-4"} />
    </span>
  );
}

// Hues that white reads well on (yellows turn muddy). Built-ins keep theirs; an installed one gets a new one on reinstall.
const ICON_HUES = [25, 50, 145, 170, 200, 235, 260, 285, 310, 345];

function iconColor(extension: Extension) {
  const seed = `${extension.id}@${catalogEntry(extension.id)?.source?.installedAt ?? ""}`;
  let hash = 0;
  for (const ch of seed) hash = (hash * 31 + ch.charCodeAt(0)) | 0;
  return `oklch(0.6 0.15 ${ICON_HUES[Math.abs(hash) % ICON_HUES.length]})`;
}

function trustNoteOf({ extension, unsandboxed }: CatalogEntry) {
  if (unsandboxed)
    return "This extension runs without the sandbox. It can read, change, and delete all your projects, use the network as you, and see what you type.";
  const trust = trustOf(extension);
  if (trust === "trusted") return "Sprocket Team has approved this extension.";
  if (trust === "unverified")
    return "Sprocket hasn't checked this extension. It runs in a sandbox, so it can only do what you allow, but it could change or break your project.";
  return undefined;
}

const TRUST = {
  "built-in": { label: "Built-in", hint: "Comes pre-installed with Sprocket" },
  unverified: { label: "Untrusted", hint: "Not checked by Sprocket (sandboxed)" },
};

/** Says so when nobody at Sprocket checked it, or when it came with Sprocket. */
export function TrustBadge({
  extension,
  onlyUntrusted,
  className,
}: {
  extension: Extension;
  onlyUntrusted?: boolean;
  className?: string;
}) {
  const trust = trustOf(extension);
  if (trust === "trusted" || (onlyUntrusted && trust !== "unverified")) return null;
  const { label, hint } = TRUST[trust];
  return (
    <Hint label={hint}>
      <Badge variant={trust === "unverified" ? "outline" : "secondary"} className={className}>
        {label}
      </Badge>
    </Hint>
  );
}

function ExtensionItem({ entry, added }: { entry: CatalogEntry; added: boolean }) {
  const trustNote = trustNoteOf(entry);
  const { extension } = entry;
  const open = activePanel.useValue() === `extension:${extension.id}`;
  const { disabled: off } = useGrants(extension.id);
  const here = useInstalled()(extension.id) || added;
  const addable = here && !added && !off && entry.running && extension.blocks.length > 0;
  const status = entry.problem ? "Stopped" : off ? "Off" : undefined;
  const [asking, setAsking] = useState<"remove" | "uninstall">();
  // What was asked stays while the dialog closes.
  const asked = useKept(asking);
  const uses = useStudio((s) => blocksFrom(s.project, extension.id));
  const others = neededFor(extension.id, useCatalog());
  const removing = removeConfirm(extension, uses);
  const confirm =
    asked === "uninstall"
      ? uninstallConfirm(extension, { added, uses, neededFor: others })
      : removing;
  const hasBlocks = extension.blocks.length > 0;
  const canUpdate = reloadable(extension.id) && entry.problem !== OUTSIDE_OFF;
  const watching = useWatching(extension.id);
  return (
    <ContextMenu>
      <ContextMenuTrigger render={<SidebarMenuItem />}>
        <PointerHint
          className="max-w-80 flex-col items-start gap-1"
          label={
            <>
              <span className="font-semibold">
                {extension.name}{" "}
                <span className="font-normal opacity-70">v{extension.version}</span>
              </span>
              <span>{extension.description}</span>
              {trustNote && <span className="opacity-70">{trustNote}</span>}
              {(added || status) && (
                <span className="opacity-70">
                  {[added && "In this project", status].filter(Boolean).join(", ")}
                </span>
              )}
            </>
          }
        >
          <SidebarMenuButton
            isActive={open}
            className={`h-auto items-start gap-2.5 py-1.5 text-xs ${here ? (addable ? "pr-12" : "") : "pr-16"} ${status ? "opacity-70" : ""}`}
            onClick={() => openExtension(extension.id, extension.name)}
          >
            <ExtensionIcon extension={extension} />
            <span className="grid min-w-0 flex-1 gap-0.5">
              <span className="flex min-w-0 items-center gap-1.5">
                <span className="truncate font-medium">{extension.name}</span>
                <TrustBadge
                  onlyUntrusted
                  extension={extension}
                  className="h-4 shrink-0 px-1 text-2xs"
                />
                {status && <span className="shrink-0 text-muted-fg">{status}</span>}
              </span>
              <span className="truncate text-muted-fg">{extension.description}</span>
              <PublisherName
                extension={extension}
                source={entry.source}
                link={false}
                className="text-[11px] text-muted-fg/80"
              />
            </span>
          </SidebarMenuButton>
        </PointerHint>
        {!here && (
          <Button
            size="xs"
            variant="secondary"
            className="absolute top-1.5 right-1"
            onClick={() => setInstalled(extension.id, true)}
          >
            Install
          </Button>
        )}
        {addable && (
          <Button
            size="xs"
            variant="secondary"
            className="absolute top-1.5 right-1"
            onClick={() => addRequest.set({ id: extension.id })}
          >
            Add
          </Button>
        )}
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem onClick={() => openExtension(extension.id, extension.name)}>
          Open Details
        </ContextMenuItem>
        {!here && (
          <ContextMenuItem onClick={() => setInstalled(extension.id, true)}>
            Install
          </ContextMenuItem>
        )}
        {here && hasBlocks && !added && (
          <ContextMenuItem
            disabledWhy={
              addable ? undefined : off ? "Turn the extension on first." : "It isn't running."
            }
            onClick={() => addRequest.set({ id: extension.id })}
          >
            Add to Project
          </ContextMenuItem>
        )}
        <ContextMenuItem
          disabledWhy={extension.required ? ALWAYS_ON : undefined}
          onClick={() => setDisabled(extension.id, !off)}
        >
          {off ? "Enable" : "Disable"}
        </ContextMenuItem>
        {!extension.builtIn && (
          <>
            <ContextMenuSeparator />
            <ContextMenuItem
              disabledWhy={off ? "Turn the extension on first." : undefined}
              onClick={() => void reloadExtension(extension)}
            >
              Reload
            </ContextMenuItem>
          </>
        )}
        {canUpdate && (
          <ContextMenuItem onClick={() => void updateExtension(extension)}>Update</ContextMenuItem>
        )}
        <ContextMenuCheckboxItem
          disabledWhy={noAutoUpdate(entry)}
          checked={watching || !!extension.builtIn}
          onCheckedChange={(checked) => setWatching(extension.id, checked)}
        >
          Auto-Update
        </ContextMenuCheckboxItem>
        <ContextMenuSeparator />
        <ContextMenuItem onClick={() => copyText(extension.id)}>Copy Extension ID</ContextMenuItem>
        <ContextMenuItem onClick={() => copyText(extension.name)}>Copy Name</ContextMenuItem>
        {(added || !extension.builtIn) && <ContextMenuSeparator />}
        {added && (
          <ContextMenuItem
            variant="destructive"
            onClick={() => (removing ? setAsking("remove") : removeFromProject(extension.id))}
          >
            Remove from Project
          </ContextMenuItem>
        )}
        {here && !added && isFromStore(extension.id) && (
          <ContextMenuItem onClick={() => setInstalled(extension.id, false)}>
            Uninstall
          </ContextMenuItem>
        )}
        {!extension.builtIn && (
          <ContextMenuItem variant="destructive" onClick={() => setAsking("uninstall")}>
            Uninstall
          </ContextMenuItem>
        )}
      </ContextMenuContent>
      {confirm && (
        <ConfirmDialog
          open={!!asking}
          onOpenChange={(next) => !next && setAsking(undefined)}
          title={confirm.title}
          description={confirm.description}
          action={confirm.action}
          onConfirm={() =>
            asked === "uninstall" ? uninstall(extension.id) : removeFromProject(extension.id)
          }
        />
      )}
    </ContextMenu>
  );
}

/** One the project uses that isn't here, so its blocks don't work. */
function MissingItem({ id, source }: { id: string; source?: string }) {
  const [installing, setInstalling] = useState(false);
  return (
    <SidebarMenuItem className="flex items-center gap-2.5 px-2 py-1.5 text-xs">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-muted-fg">
        <RiPuzzle2Line className="size-4" aria-hidden />
      </span>
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className="truncate font-medium">{id}</span>
        <span className="truncate text-muted-fg">Not installed</span>
      </span>
      {source && (
        <Button
          size="xs"
          variant="secondary"
          disabled={installing}
          onClick={() => {
            setInstalling(true);
            void installMissing(id, source).finally(() => setInstalling(false));
          }}
        >
          Install
        </Button>
      )}
      <Button size="xs" variant="ghost" onClick={() => removeFromProject(id)}>
        Remove
      </Button>
    </SidebarMenuItem>
  );
}
