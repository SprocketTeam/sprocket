import {
  RiAlertLine,
  RiExternalLinkLine,
  RiFileCopyLine,
  RiMoreLine,
  RiPuzzle2Line,
  RiRefreshLine,
  RiRestartLine,
} from "@remixicon/react";
import type { IDockviewPanelProps } from "dockview-react";
import { useState } from "react";
import { Alert, AlertDescription, AlertTitle } from "@sprocket/ui/chrome/alert";
import { Button } from "@sprocket/ui/chrome/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@sprocket/ui/chrome/dropdown-menu";
import { Empty, EmptyDescription } from "@sprocket/ui/chrome/empty";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@sprocket/ui/chrome/tabs";
import { contributionCount } from "../../../extensions/contributionSummary.ts";
import {
  dependencyHere,
  missingDependencies,
  OUTSIDE_OFF,
  reloadable,
  setDisabled,
  uninstall,
  useCatalog,
  useGrants,
  type CatalogEntry,
} from "../../../extensions/installed.ts";
import {
  ALWAYS_ON,
  installDependency,
  neededFor,
  noAutoUpdate,
  openDependency,
  reloadExtension,
  removeConfirm,
  removeFromProject,
  uninstallConfirm,
  updateExtension,
} from "../../../extensions/manage.ts";
import { setWatching, useWatching } from "../../../extensions/devLoop.ts";
import { PublisherName } from "../../../extensions/PublisherName.tsx";
import { addRequest } from "../../../extensions/requests.ts";
import { isFromStore, setInstalled, useInstalled } from "../../../extensions/store.ts";
import { blocksFrom } from "../../../extensions/uses.ts";
import { OutsideLink } from "../../../links/OutsideLink.tsx";
import { TeamLinks } from "../../../links/rule.ts";
import { useStudio } from "../../../project/store.ts";
import { copyText } from "../../../ui/copy.ts";
import { Hint } from "../../../ui/Hint.tsx";
import { Markdown } from "../../../ui/Markdown.tsx";
import { ExtensionIcon, TrustBadge } from "../../sidebar/ExtensionsView.tsx";
import { ActivityLog } from "./ExtensionActivity.tsx";
import { ExtensionContributions } from "./ExtensionContributions.tsx";
import { ExtensionInfo } from "./ExtensionInfo.tsx";
import { ExtensionPermissions } from "./ExtensionPermissions.tsx";
import { Readme } from "./ExtensionReadme.tsx";

export function ExtensionPanel({ params }: IDockviewPanelProps<{ id: string }>) {
  const entry = useCatalog().find((e) => e.extension.id === params.id);
  const added = useStudio((s) => s.project.extensions?.includes(params.id) ?? false);
  const { disabled: off } = useGrants(params.id);
  const [picked, setPicked] = useState("details");

  // no such extension
  if (!entry)
    return (
      <Empty className="p-4">
        <EmptyDescription>
          This extension doesn't exist in the registry or isn't installed.
        </EmptyDescription>
      </Empty>
    );
  const { extension } = entry;
  const missing = missingDependencies(extension);
  const contributions = contributionCount(extension);
  const tab = picked === "changelog" && !extension.changelog ? "details" : picked;
  return (
    <TeamLinks.Provider value={extension.builtIn === true}>
      <div className="@container/ext size-full overflow-auto">
        <Header entry={entry} added={added} off={off} />
        {entry.unsandboxed && (
          <Alert variant="destructive" className="mx-4 mt-4 w-auto @lg/ext:mx-6">
            <RiAlertLine />
            <AlertTitle>Runs without the sandbox</AlertTitle>
            <AlertDescription>
              It was imported from a file to run in the studio itself, so it can do anything
              Sprocket can, whatever its permissions say. Uninstall it if you don't trust where it
              came from.
            </AlertDescription>
          </Alert>
        )}
        {entry.problem && (
          <Alert variant="destructive" className="mx-4 mt-4 w-auto @lg/ext:mx-6">
            <RiAlertLine />
            <AlertTitle>It isn't running</AlertTitle>
            <AlertDescription>{entry.problem}</AlertDescription>
          </Alert>
        )}
        {missing.length > 0 && (
          <Alert className="mx-4 mt-4 w-auto @lg/ext:mx-6">
            <RiAlertLine />
            <AlertTitle>It needs other extensions</AlertTitle>
            <AlertDescription>
              <ul className="grid gap-2">
                {missing.map((dependency) => (
                  <li key={dependency.id} className="flex flex-wrap items-center gap-2">
                    <span>
                      <code>{dependency.id}</code> {dependency.version}
                    </span>
                    <Button
                      size="xs"
                      variant="outline"
                      disabledWhy={dependency.source ? undefined : "Nothing says where to get it."}
                      onClick={() => void installDependency(extension, dependency)}
                    >
                      Install…
                    </Button>
                  </li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        )}
        <div className="grid gap-8 px-4 py-4 @lg/ext:px-6 @2xl/ext:grid-cols-[minmax(0,1fr)_14rem] @2xl/ext:gap-6">
          {/* Controlled, because the tabs change while the page is behind another. */}
          <Tabs value={tab} onValueChange={(v) => setPicked(String(v))} className="min-w-0">
            <TabsList
              variant="line"
              className="max-w-full justify-start overflow-x-auto scrollbar-none"
            >
              <TabsTrigger value="details">Details</TabsTrigger>
              <TabsTrigger value="contributions">
                Contributions <Count value={contributions} />
              </TabsTrigger>
              <TabsTrigger value="permissions">
                Permissions <Count value={extension.permissions.length} />
              </TabsTrigger>
              {extension.changelog && <TabsTrigger value="changelog">Changelog</TabsTrigger>}
              <TabsTrigger value="activity">Activity</TabsTrigger>
            </TabsList>
            <TabsContent value="details" className="min-w-0 pt-3">
              <Readme extension={extension} />
            </TabsContent>
            <TabsContent value="contributions" className="min-w-0 pt-3">
              <ExtensionContributions entry={entry} />
            </TabsContent>
            <TabsContent value="permissions" className="min-w-0 pt-3">
              <ExtensionPermissions entry={entry} />
            </TabsContent>
            {extension.changelog && (
              <TabsContent value="changelog" className="min-w-0 pt-3">
                <Markdown className="max-w-3xl text-sm">{extension.changelog}</Markdown>
              </TabsContent>
            )}
            <TabsContent value="activity" className="min-w-0 pt-3">
              <ActivityLog id={extension.id} />
            </TabsContent>
          </Tabs>
          <ExtensionInfo entry={entry} />
        </div>
      </div>
    </TeamLinks.Provider>
  );
}

function Count({ value }: { value: number }) {
  if (!value) return null;
  return (
    <span className="rounded-full bg-muted px-1.5 text-[11px] text-muted-fg tabular-nums">
      {value}
    </span>
  );
}

function Header({ entry, added, off }: { entry: CatalogEntry; added: boolean; off: boolean }) {
  const { extension } = entry;
  const [updating, setUpdating] = useState(false);
  const hasBlocks = (extension.contributes.blocks?.length ?? 0) > 0;
  const canUpdate = reloadable(extension.id) && entry.problem !== OUTSIDE_OFF;
  const watching = useWatching(extension.id);
  const uses = useStudio((s) => blocksFrom(s.project, extension.id));
  const others = neededFor(extension.id, useCatalog());
  const here = useInstalled()(extension.id) || added;
  const update = async () => {
    setUpdating(true);
    try {
      await updateExtension(extension);
    } finally {
      setUpdating(false);
    }
  };
  const status = entry.problem ? "Stopped" : off ? "Off" : undefined;
  return (
    <header className="flex flex-col gap-3 border-b px-4 py-4 @md/ext:flex-row @md/ext:gap-4 @lg/ext:px-6 @lg/ext:py-5">
      <ExtensionIcon extension={extension} size="lg" />
      <div className="grid min-w-0 gap-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h1 className="text-lg font-semibold wrap-break-word @lg/ext:text-xl">
            {extension.name}
          </h1>
          <TrustBadge extension={extension} />
          {status && <span className="text-sm text-muted-fg">{status}</span>}
        </div>
        <div className="flex items-center gap-2 min-w-0 text-sm text-muted-fg">
          <PublisherName extension={extension} source={entry.source} />
          <span className="shrink-0">v{extension.version}</span>
        </div>
        <p className="text-sm">{extension.description}</p>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          {!here && (
            <Button size="sm" onClick={() => setInstalled(extension.id, true)}>
              Install
            </Button>
          )}
          {here && hasBlocks && !added && (
            <Button
              size="sm"
              disabledWhy={
                off
                  ? "Turn the extension on first."
                  : entry.running
                    ? undefined
                    : "It isn't running."
              }
              onClick={() => addRequest.set({ id: extension.id })}
            >
              Add to project
            </Button>
          )}
          {canUpdate && (
            <Button
              size="sm"
              tooltip="Download it again from where it was installed"
              disabled={updating}
              onClick={() => void update()}
            >
              {updating ? (
                <>
                  <RiRefreshLine className="animate-spin" /> Updating...
                </>
              ) : (
                "Update"
              )}
            </Button>
          )}
          <Button
            size="sm"
            variant="outline"
            disabledWhy={extension.required ? ALWAYS_ON : undefined}
            onClick={() => setDisabled(extension.id, !off)}
          >
            {off ? "Enable" : "Disable"}
          </Button>
          {added && (
            <Button
              size="sm"
              variant="ghost"
              confirm={removeConfirm(extension, uses)}
              onClick={() => removeFromProject(extension.id)}
            >
              Remove
            </Button>
          )}
          {here && !added && isFromStore(extension.id) && (
            <Button
              size="sm"
              variant="destructive"
              onClick={() => setInstalled(extension.id, false)}
            >
              Uninstall
            </Button>
          )}
          {!extension.builtIn && (
            <Button
              size="sm"
              variant="destructive"
              confirm={uninstallConfirm(extension, { added, uses, neededFor: others })}
              onClick={() => uninstall(extension.id)}
            >
              Uninstall
            </Button>
          )}
          {extension.repository && (
            <Button
              size="sm"
              variant="ghost"
              render={<OutsideLink address={extension.repository} />}
            >
              Repository <RiExternalLinkLine />
            </Button>
          )}
          <DropdownMenu>
            <Hint label="More Options">
              <DropdownMenuTrigger
                render={<Button size="icon-sm" variant="ghost" aria-label="More Options" />}
              >
                <RiMoreLine />
              </DropdownMenuTrigger>
            </Hint>
            <DropdownMenuContent align="start" className="min-w-44">
              {!extension.builtIn && (
                <DropdownMenuItem
                  disabledWhy={off ? "Turn the extension on first." : undefined}
                  onClick={() => void reloadExtension(extension)}
                >
                  <RiRestartLine /> Reload
                </DropdownMenuItem>
              )}
              <DropdownMenuCheckboxItem
                disabledWhy={noAutoUpdate(entry)}
                checked={watching || !!extension.builtIn}
                onCheckedChange={(checked) => setWatching(extension.id, checked)}
              >
                Auto-Update
              </DropdownMenuCheckboxItem>
              <DropdownMenuItem onClick={() => copyText(extension.id)}>
                <RiFileCopyLine /> Copy Extension ID
              </DropdownMenuItem>
              {extension.dependencies && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuGroup>
                    <DropdownMenuLabel>Dependencies</DropdownMenuLabel>
                    {extension.dependencies.map((dependency) => {
                      const here = dependencyHere(dependency);
                      return (
                        <DropdownMenuItem
                          key={dependency.id}
                          disabledWhy={
                            here || dependency.source ? undefined : "Nothing says where to get it."
                          }
                          onClick={() => void openDependency(extension, dependency)}
                        >
                          <RiPuzzle2Line /> {here ? here.name : `Install ${dependency.id}…`}
                        </DropdownMenuItem>
                      );
                    })}
                  </DropdownMenuGroup>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  );
}
