import { TRASH_DAYS } from "@sprocket/course";
import {
  RiAddLine,
  RiCloudLine,
  RiDeleteBinLine,
  RiEditLine,
  RiExportLine,
  RiFileCopyLine,
  RiFileLine,
  RiFolderOpenLine,
  RiFolderTransferLine,
  RiGamepadLine,
  RiGridLine,
  RiLayoutRowLine,
  RiListUnordered,
  RiLoader4Line,
  RiMoreLine,
  RiSearchLine,
  RiWifiOffLine,
  type RemixiconComponentType,
} from "@remixicon/react";
import { cn } from "@sprocket/ui/lib/utils";
import { Fragment, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@sprocket/ui/chrome/alert-dialog";
import { Badge } from "@sprocket/ui/chrome/badge";
import { Button } from "@sprocket/ui/chrome/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@sprocket/ui/chrome/dialog";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@sprocket/ui/chrome/context-menu";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@sprocket/ui/chrome/dropdown-menu";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@sprocket/ui/chrome/empty";
import { HoldButton } from "@sprocket/ui/chrome/hold-button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@sprocket/ui/chrome/input-group";
import { Skeleton } from "@sprocket/ui/chrome/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@sprocket/ui/chrome/tabs";
import { SegmentedControl, SegmentedControlItem } from "@sprocket/ui/chrome/segmented-control";
import { usePreference } from "@sprocket/ui/hooks/use-preference";
import { openSignIn, useAccount } from "../../account/client.ts";
import { CLOUD_EXTENSION } from "../../cloud/publish.ts";
import { cloudErrorText } from "../../cloud/saveState.ts";
import { useGrants } from "../../extensions/installed.ts";
import { acquireAssetUrl, assetIdOf, formatSize, releaseAssetUrl } from "../../project/assets.ts";
import { findEntry, type ProjectEntry } from "../../project/files.ts";
import { projectUnsaved } from "../../project/savedScripts.ts";
import { useSetting } from "../../settings.ts";
import { store, useStudio } from "../../project/store.ts";
import { createRequest } from "../../extensions/requests.ts";
import { ago, useNow } from "../../time.ts";
import { Hint } from "../../ui/Hint.tsx";
import { useKept } from "../../ui/useKept.ts";
import { openProjectRequest } from "../shell/commands.ts";
import { placeRequest } from "../../cloud/commands.ts";
import { notify } from "../shell/notifications.ts";
import { deleteProject, duplicate, openFile, openProject } from "./actions.ts";
import { exportRequest } from "./exportAction.ts";
import {
  browserSource,
  browserView,
  cloudList,
  deleteCloudProject,
  emptyList,
  loadCloudProjects,
  loadTeams,
  localCopyOf,
  localSummary,
  openCloudProject,
  teamList,
  useOnline,
  type BrowserSource,
  type BrowserView,
  type CloudList,
  type CloudProject,
  type CloudTeam,
} from "./projectBrowser.ts";
import { requestNewInTeam, requestRename, TEMPLATE_ICONS, useProjects } from "./projectDialogs.ts";

export function OpenProjectDialog() {
  const open = useSyncExternalStore(
    openProjectRequest.subscribe,
    openProjectRequest.get,
    () => false,
  );
  return (
    <Dialog open={open} onOpenChange={openProjectRequest.set}>
      <DialogContent size="large">
        <ProjectBrowser />
      </DialogContent>
    </Dialog>
  );
}

const close = () => openProjectRequest.set(false);

function matches(needle: string, ...fields: (string | undefined)[]) {
  return !needle || fields.some((f) => f?.toLowerCase().includes(needle));
}

const localMatches = (projects: ProjectEntry[], needle: string) =>
  projects.filter((p) => matches(needle, p.name, p.file, p.path));

const cloudProjectsOf = (list: CloudList) => ("projects" in list ? (list.projects ?? []) : []);
/** The person's own, and then each team's. */
const cloudMatches = (list: CloudList, teams: CloudTeam[], needle: string) => [
  ...cloudProjectsOf(list).filter((p) => matches(needle, p.name)),
  ...teams.flatMap((team) => team.projects.filter((p) => matches(needle, p.name, team.name))),
];

function openLocal(id: string) {
  close();
  if (id !== store.state.workspace) openProject(id);
}

const showExport = () => exportRequest.set(true);

const openingCloud = createRequest<string | null>(null);

function openCloud(project: CloudProject, then?: () => void) {
  if (openingCloud.get()) return;
  openingCloud.set(cloudKey(project));
  openCloudProject(project, then).then(
    () => {
      openingCloud.set(null);
      close();
    },
    (error: unknown) => {
      openingCloud.set(null);
      notify({
        title: `Couldn't open ${project.name}`,
        detail: error instanceof Error ? error.message : String(error),
        kind: "error",
      });
    },
  );
}

function deleteCloud(project: CloudProject) {
  deleteCloudProject(project).catch((error: unknown) =>
    notify({
      title: `Couldn't delete ${project.name} from Sprocket Cloud`,
      detail: cloudErrorText(error, navigator.onLine),
      kind: "error",
    }),
  );
}

function ProjectBrowser() {
  const cloudShown = !useGrants(CLOUD_EXTENSION).disabled;
  const picked = usePreference(browserSource).value;
  const source: BrowserSource = cloudShown ? picked : "local";
  const view = usePreference(browserView).value;
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const current = useStudio((s) => s.workspace);
  const [selected, setSelected] = useState<string>(current);
  const projects = useProjects();
  const list = cloudList.useValue();
  const { teams } = teamList.useValue();
  const openFirst = () => {
    if (source === "local") {
      const first = localMatches(projects, needle)[0];
      if (first) openLocal(first.id);
    } else if (list.state === "ready") {
      const first = cloudMatches(list, teams, needle)[0];
      if (first) openCloud(first);
    }
  };
  return (
    <Tabs
      value={source}
      onValueChange={(value) => browserSource.set(value as BrowserSource)}
      className="contents"
    >
      <DialogHeader>
        <DialogTitle>Open Project</DialogTitle>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {cloudShown && (
            <TabsList>
              <TabsTrigger value="local">This Device</TabsTrigger>
              <TabsTrigger value="cloud">Sprocket Cloud</TabsTrigger>
            </TabsList>
          )}
          <InputGroup className="h-8 min-w-40 flex-1">
            <InputGroupAddon>
              <RiSearchLine />
            </InputGroupAddon>
            <InputGroupInput
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") openFirst();
              }}
              placeholder="Search projects"
              aria-label="Search projects"
            />
          </InputGroup>
          <SegmentedControl
            aria-label="View"
            value={view}
            onValueChange={(next) => browserView.set(next as BrowserView)}
          >
            <Hint label="Grid">
              <SegmentedControlItem value="grid" aria-label="Grid">
                <RiGridLine />
              </SegmentedControlItem>
            </Hint>
            <Hint label="List">
              <SegmentedControlItem value="list" aria-label="List">
                <RiListUnordered />
              </SegmentedControlItem>
            </Hint>
          </SegmentedControl>
        </div>
      </DialogHeader>
      <TabsContent value="local" className="flex min-h-0 flex-col">
        <LocalProjects
          needle={needle}
          query={query}
          view={view}
          selected={selected}
          onSelect={setSelected}
        />
      </TabsContent>
      {cloudShown && (
        <TabsContent value="cloud" className="flex min-h-0 flex-col">
          <CloudProjects
            needle={needle}
            query={query}
            view={view}
            selected={selected}
            onSelect={setSelected}
          />
        </TabsContent>
      )}
    </Tabs>
  );
}

interface ViewProps {
  needle: string;
  query: string;
  view: BrowserView;
  selected: string;
  onSelect: (key: string) => void;
}

function LocalProjects({ needle, query, view, selected, onSelect }: ViewProps) {
  const projects = useProjects();
  const counts = useSetting("files.unsaved");
  const current = useStudio((s) => s.workspace);
  const now = useNow();
  const [deleting, setDeleting] = useState<ProjectEntry | null>(null);
  const shownDeleting = useKept(deleting);
  const shown = localMatches(projects, needle);
  const open = openLocal;
  return (
    <>
      <ProjectItems view={view} label="Projects on this device">
        {projects.length === 0 ? (
          <Message title="No projects" />
        ) : shown.length === 0 ? (
          <NoMatches query={query} />
        ) : (
          shown.map((p) => {
            const summary = localSummary(p.id);
            const where = p.path ?? p.file;
            return (
              <ProjectItem
                key={p.id}
                view={view}
                name={p.name}
                selected={selected === p.id}
                onSelect={() => onSelect(p.id)}
                onOpen={() => open(p.id)}
                thumbnail={
                  <Thumbnail
                    workspace={p.id}
                    src={summary.thumbnail}
                    icon={kindIcon(p.template, summary.type)}
                  />
                }
                badge={p.id === current ? "Open" : undefined}
                detail={`Edited ${ago(p.modified, now)}`}
                extra={where && `${where}${projectUnsaved(p, counts) ? " (unsaved changes)" : ""}`}
                actions={[
                  { label: "Open", icon: RiFolderOpenLine, run: () => open(p.id) },
                  { label: "Rename…", icon: RiEditLine, run: () => requestRename(p.id) },
                  {
                    label: "Duplicate",
                    icon: RiFileCopyLine,
                    run: () => {
                      close();
                      void duplicate(p.id);
                    },
                  },
                  {
                    label: "Export…",
                    icon: RiExportLine,
                    run: () => {
                      close();
                      openProject(p.id, showExport);
                    },
                  },
                  {
                    label: "Delete…",
                    icon: RiDeleteBinLine,
                    destructive: true,
                    separated: true,
                    run: () => setDeleting(p),
                  },
                ]}
              />
            );
          })
        )}
      </ProjectItems>
      <BrowserFooter canOpen={!!findEntry(selected)} onOpen={() => open(selected)} />
      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{shownDeleting?.name}”?</AlertDialogTitle>
            <AlertDialogDescription>
              It's removed from this device, with its Timeline and commits.
              {(shownDeleting?.path ?? shownDeleting?.file) &&
                ` ${shownDeleting.path ?? shownDeleting.file} isn't touched.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <HoldButton
              onHold={() => {
                if (deleting) deleteProject(deleting.id);
                setDeleting(null);
              }}
            >
              Hold to Delete
            </HoldButton>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

const cloudKey = ({ id, team }: CloudProject) => `cloud:${team ? `${team.id}:` : ""}${id}`;

function CloudProjects({ needle, query, view, selected, onSelect }: ViewProps) {
  const list = cloudList.useValue();
  const { teams, failed: teamsFailed } = teamList.useValue();
  const account = useAccount();
  const online = useOnline();
  const now = useNow();
  const opening = openingCloud.useValue();
  const signedIn = account?.user?.id ?? null;
  const [deleting, setDeleting] = useState<CloudProject | null>(null);
  const shownDeleting = useKept(deleting);
  useEffect(() => {
    if (!online) return;
    void loadCloudProjects();
    void loadTeams();
  }, [online, signedIn]);
  const shown = cloudMatches(list, teams, needle);
  const empty = emptyList(needle, shown.length, teams.length);
  const open = openCloud;
  const picked = shown.find((p) => cloudKey(p) === selected);
  const retry = (
    <Button variant="outline" size="sm" onClick={() => void loadCloudProjects()}>
      Try Again
    </Button>
  );
  let body: ReactNode;
  if (!online || list.state === "offline")
    body = (
      <Message icon={RiWifiOffLine} title="You're offline">
        {online && retry}
      </Message>
    );
  else if (list.state === "signedOut")
    body = (
      <Message icon={RiCloudLine} title="Sign in to see your Sprocket Cloud projects">
        <Button size="sm" onClick={() => openSignIn()}>
          Sign In
        </Button>
      </Message>
    );
  else if (list.state === "error")
    body = (
      <Message title="Couldn't load your projects" description={list.message}>
        {retry}
      </Message>
    );
  // An empty list from before is an answer too, so only the first load shows the skeleton.
  else if (list.state === "idle" || (list.state === "loading" && !list.projects))
    body = <LoadingItems view={view} />;
  else if (empty === "none")
    body = (
      <Message
        icon={RiCloudLine}
        title="No projects"
        description="Projects you upload to Sprocket Cloud show here."
      />
    );
  else if (empty === "noMatches") body = <NoMatches query={query} />;
  else {
    const item = (p: CloudProject) => (
      <CloudItem
        key={cloudKey(p)}
        project={p}
        view={view}
        selected={selected === cloudKey(p)}
        opening={opening}
        now={now}
        canMove={teams.length > 0}
        onSelect={() => onSelect(cloudKey(p))}
        onDelete={() => setDeleting(p)}
      />
    );
    const own = shown.filter((p) => !p.team);
    body = teams.length ? (
      <>
        {(own.length > 0 || !needle) && (
          <PlaceHeading name="My Projects" empty={own.length === 0} />
        )}
        {own.map(item)}
        {teams.map((team) => {
          const theirs = shown.filter((p) => p.team?.id === team.id);
          if (needle && !theirs.length) return null;
          return (
            <Fragment key={team.id}>
              <PlaceHeading
                name={team.name}
                empty={theirs.length === 0}
                onNew={() => {
                  close();
                  requestNewInTeam(team);
                }}
              />
              {theirs.map(item)}
            </Fragment>
          );
        })}
      </>
    ) : (
      shown.map(item)
    );
  }
  return (
    <>
      <ProjectItems view={view} label="Sprocket Cloud projects" busy={list.state === "loading"}>
        {teamsFailed && list.state === "ready" && (
          <p role="alert" className="col-span-full p-2 text-sm text-destructive">
            Couldn't load your teams. {teamsFailed}
          </p>
        )}
        {body}
      </ProjectItems>
      <BrowserFooter canOpen={!!picked && !opening} onOpen={() => picked && open(picked)} />
      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Move “{shownDeleting?.name}” to the trash?</AlertDialogTitle>
            <AlertDialogDescription>
              You can restore it for {TRASH_DAYS} days on your dashboard, and it still uses{" "}
              {shownDeleting?.team ? "the team owner's storage" : "your storage"} until then. If
              it's shared, its link stops working now. Copies saved on a device stay.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (deleting) deleteCloud(deleting);
                setDeleting(null);
              }}
            >
              Move to Trash
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function PlaceHeading({
  name,
  empty,
  onNew,
}: {
  name: string;
  empty: boolean;
  onNew?: () => void;
}) {
  return (
    <div role="presentation" className="col-span-full flex flex-col gap-1 px-1 pt-2 first:pt-0">
      <div className="flex h-7 items-center justify-between gap-2">
        <span className="truncate text-xs font-medium text-muted-fg">{name}</span>
        {onNew && (
          <Button size="sm" variant="ghost" onClick={onNew}>
            <RiAddLine /> New Project
          </Button>
        )}
      </div>
      {empty && <span className="pb-2 text-xs text-muted-fg">No projects</span>}
    </div>
  );
}

function CloudItem({
  project: p,
  view,
  selected,
  opening,
  now,
  canMove,
  onSelect,
  onDelete,
}: {
  project: CloudProject;
  view: BrowserView;
  selected: boolean;
  /** The one that's opening, if any. */
  opening: string | null;
  now: number;
  canMove: boolean;
  onSelect: () => void;
  onDelete: () => void;
}) {
  const local = localCopyOf(p);
  const summary = local ? localSummary(local) : undefined;
  const manage = p.manage !== false;
  return (
    <ProjectItem
      view={view}
      name={p.name}
      selected={selected}
      onSelect={onSelect}
      onOpen={() => openCloud(p)}
      thumbnail={
        <Thumbnail
          workspace={local}
          src={summary?.thumbnail}
          icon={local ? kindIcon(findEntry(local)?.template, summary?.type) : RiCloudLine}
          busy={opening === cloudKey(p)}
        />
      }
      badge={local ? "On this device" : undefined}
      detail={`Published ${ago(p.updatedAt, now)}`}
      extra={formatSize(p.size)}
      actions={[
        {
          label: "Open",
          icon: RiFolderOpenLine,
          disabled: !!opening,
          run: () => openCloud(p),
        },
        {
          label: "Export…",
          icon: RiExportLine,
          disabled: !!opening,
          run: () => openCloud(p, showExport),
        },
        ...(canMove && manage
          ? [
              {
                label: "Move…",
                icon: RiFolderTransferLine,
                disabled: !!opening,
                run: () => placeRequest.set(p),
              },
            ]
          : []),
        ...(manage
          ? [
              {
                label: "Move to Trash…",
                icon: RiDeleteBinLine,
                destructive: true,
                separated: true,
                disabled: !!opening,
                run: onDelete,
              },
            ]
          : []),
      ]}
    />
  );
}

function BrowserFooter({ canOpen, onOpen }: { canOpen: boolean; onOpen: () => void }) {
  return (
    <DialogFooter>
      <Button
        variant="outline"
        className="sm:mr-auto"
        onClick={() => {
          close();
          void openFile();
        }}
      >
        <RiFolderOpenLine /> Open File…
      </Button>
      <Button variant="outline" onClick={close}>
        Cancel
      </Button>
      <Button disabledWhy={!canOpen ? "Select a project first" : undefined} onClick={onOpen}>
        Open
      </Button>
    </DialogFooter>
  );
}

const TYPE_ICONS: Record<string, RemixiconComponentType> = {
  app: RiLayoutRowLine,
  game: RiGamepadLine,
};

function kindIcon(template: string | undefined, type: string | undefined) {
  return (template && TEMPLATE_ICONS[template]) || (type && TYPE_ICONS[type]) || RiFileLine;
}

const GRID = "grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] content-start gap-3";

function ProjectItems({
  view,
  label,
  busy,
  children,
}: {
  view: BrowserView;
  label: string;
  busy?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      role="listbox"
      aria-label={label}
      aria-busy={busy || undefined}
      className={cn("min-h-0 flex-1 overflow-auto p-3", view === "grid" ? GRID : "flex flex-col")}
    >
      {children}
    </div>
  );
}

interface ProjectAction {
  label: string;
  icon: RemixiconComponentType;
  run: () => void;
  destructive?: boolean;
  separated?: boolean;
  disabled?: boolean;
}

function ProjectItem({
  view,
  name,
  selected,
  onSelect,
  onOpen,
  thumbnail,
  badge,
  detail,
  extra,
  actions,
}: {
  view: BrowserView;
  name: string;
  selected: boolean;
  onSelect: () => void;
  onOpen: () => void;
  thumbnail: ReactNode;
  badge?: string;
  detail: string;
  extra?: string;
  actions?: ProjectAction[];
}) {
  const grid = view === "grid";
  const dropdown = actions && actions.length > 1 && (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={`More actions for ${name}`}
            onClick={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
            className="shrink-0 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100"
          />
        }
      >
        <RiMoreLine />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {actions.map((a) => (
          <Fragment key={a.label}>
            {a.separated && <DropdownMenuSeparator />}
            <DropdownMenuItem
              variant={a.destructive ? "destructive" : "default"}
              disabled={a.disabled}
              onClick={a.run}
            >
              <a.icon /> {a.label}
            </DropdownMenuItem>
          </Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
  const rowProps = {
    role: "option",
    "aria-selected": selected,
    tabIndex: 0,
    onClick: onSelect,
    onContextMenu: onSelect,
    onDoubleClick: onOpen,
    onKeyDown: (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.target !== e.currentTarget) return;
      if (e.key === "Enter") onOpen();
      else if (actions?.length && (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10"))) {
        e.preventDefault();
        const box = e.currentTarget.getBoundingClientRect();
        e.currentTarget.dispatchEvent(
          new MouseEvent("contextmenu", {
            bubbles: true,
            cancelable: true,
            clientX: box.left + 24,
            clientY: box.top + 24,
          }),
        );
      }
    },
    className: cn(
      "group flex min-w-0 cursor-default rounded-md outline-none hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring",
      grid ? "flex-col gap-2 border p-2" : "items-center gap-3 px-3 py-2",
      selected && "bg-accent text-accent-fg hover:bg-accent",
    ),
  };
  const content = (
    <>
      <div
        className={cn(
          "shrink-0 overflow-hidden rounded-sm bg-muted",
          grid ? "aspect-video w-full" : "h-9 w-16",
        )}
      >
        {thumbnail}
      </div>
      <div className="flex min-w-0 items-start gap-1">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate text-sm font-medium">{name}</span>
            {badge && (
              <Badge variant="secondary" className="h-4 shrink-0 px-1">
                {badge}
              </Badge>
            )}
          </div>
          <div className="truncate text-xs text-muted-fg">
            {detail}
            {extra && !grid && ` - ${extra}`}
          </div>
          {extra && grid && <div className="truncate text-xs text-muted-fg">{extra}</div>}
        </div>
        {dropdown}
      </div>
    </>
  );
  if (!actions?.length) return <div {...rowProps}>{content}</div>;
  return (
    <ContextMenu>
      <ContextMenuTrigger render={<div {...rowProps} />}>{content}</ContextMenuTrigger>
      <ContextMenuContent className="min-w-44">
        {actions.map((a) => (
          <Fragment key={a.label}>
            {a.separated && <ContextMenuSeparator />}
            <ContextMenuItem
              variant={a.destructive ? "destructive" : "default"}
              disabled={a.disabled}
              onClick={a.run}
            >
              <a.icon /> {a.label}
            </ContextMenuItem>
          </Fragment>
        ))}
      </ContextMenuContent>
    </ContextMenu>
  );
}

function LoadingItems({ view }: { view: BrowserView }) {
  return Array.from({ length: 6 }, (_, i) =>
    view === "grid" ? (
      <div key={i} className="flex flex-col gap-2 rounded-md border p-2">
        <Skeleton className="aspect-video w-full rounded-sm" />
        <Skeleton className="h-4 w-2/3" />
        <Skeleton className="h-3 w-1/3" />
      </div>
    ) : (
      <div key={i} className="flex items-center gap-3 px-3 py-2">
        <Skeleton className="h-9 w-16 rounded-sm" />
        <div className="flex flex-1 flex-col gap-1.5">
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="h-3 w-1/4" />
        </div>
      </div>
    ),
  );
}

function Message({
  icon: Icon,
  title,
  description,
  children,
}: {
  icon?: RemixiconComponentType;
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <Empty className="col-span-full">
      <EmptyHeader>
        {Icon && (
          <EmptyMedia variant="icon">
            <Icon />
          </EmptyMedia>
        )}
        <EmptyTitle>{title}</EmptyTitle>
        {description && <EmptyDescription>{description}</EmptyDescription>}
      </EmptyHeader>
      {children && <EmptyContent>{children}</EmptyContent>}
    </Empty>
  );
}

function NoMatches({ query }: { query: string }) {
  return <Message title="No matches" description={`No project is named “${query.trim()}”.`} />;
}

function Thumbnail({
  workspace,
  src,
  icon: Icon,
  busy,
}: {
  workspace: string | undefined;
  src: string | undefined;
  icon: RemixiconComponentType;
  busy?: boolean;
}) {
  const url = useThumbnailUrl(workspace, src);
  const [broken, setBroken] = useState<string | null>(null);
  return (
    <div className="relative flex size-full items-center justify-center">
      {url && broken !== url ? (
        <img
          src={url}
          alt=""
          draggable={false}
          onError={() => setBroken(url)}
          className="size-full object-contain p-1.5"
        />
      ) : (
        <Icon className="size-1/3 max-h-8 text-muted-fg" aria-hidden />
      )}
      {busy && (
        <div className="absolute inset-0 flex items-center justify-center bg-background/60">
          <RiLoader4Line className="size-5 animate-spin" aria-label="Opening" />
        </div>
      )}
    </div>
  );
}

/** A thumbnail's address: `asset:<id>` becomes an object URL for that project's stored bytes. */
function useThumbnailUrl(workspace: string | undefined, src: string | undefined) {
  const id = assetIdOf(src);
  const key = workspace && id ? `${workspace}/${id}` : null;
  const [resolved, setResolved] = useState<{ key: string; url: string | undefined }>();
  useEffect(() => {
    if (!workspace || !id || !key) return;
    let live = true;
    void acquireAssetUrl(workspace, id).then((url) => live && setResolved({ key, url }));
    return () => {
      live = false;
      releaseAssetUrl(workspace, id);
    };
  }, [workspace, id, key]);
  if (!id) return src;
  return resolved && resolved.key === key ? resolved.url : undefined;
}
