import {
  RiArrowGoBackLine,
  RiDeleteBinLine,
  RiFileLine,
  RiGamepadLine,
  RiLinkM,
  RiTeamLine,
  RiWindowLine,
  type RemixiconComponentType,
} from "@remixicon/react";
import { Button, type ButtonConfirm } from "@sprocket/ui/chrome/button";
import { FieldError } from "@sprocket/ui/chrome/field";
import { PickAll, PickBox, PickList } from "@sprocket/ui/chrome/pick-list";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@sprocket/ui/chrome/select";
import { cn } from "@sprocket/ui/lib/utils";
import { useState, type ReactNode } from "react";
import { size } from "#lib/dashboard/format.ts";
import { Search } from "#lib/dashboard/Search.tsx";
import { SortHead, useSort } from "#lib/dashboard/sort.tsx";
import { KINDS, type Kind } from "./kinds.ts";
import type { CloudSearch } from "./useCloudQuery.ts";
import { useMany, type Named } from "./useMany.ts";

export interface CloudRow extends Named {
  /** An ID alone can be in two teams. */
  key: string;
  kind: Exclude<Kind, "trash">;
  /** The team's name. */
  place?: string;
  bytes: number;
  at: number;
  when: string;
  href?: string;
  /** Deleting it ends its link. */
  shared?: boolean;
}

const ICONS: Record<Kind, RemixiconComponentType> = {
  games: RiGamepadLine,
  apps: RiWindowLine,
  other: RiFileLine,
  shared: RiLinkM,
  teams: RiTeamLine,
  trash: RiDeleteBinLine,
};
const TYPES: Record<Exclude<Kind, "trash">, string> = {
  games: "Game",
  apps: "App",
  other: "Project",
  shared: "Shared copy",
  teams: "Team project",
};

const COLUMNS = {
  name: { text: (file: CloudRow) => file.name },
  edited: { number: (file: CloudRow) => file.at },
  size: { number: (file: CloudRow) => file.bytes },
};
type By = keyof typeof COLUMNS;

/** Shows the list's part of the storage as a chip, so it's clear what else is left out. */
function CloudSearchBox({ search }: { search: CloudSearch }) {
  const part = KINDS.find(({ id }) => id === search.kind);
  return (
    <Search
      value={search.text}
      onChange={search.type}
      chip={part && { label: part.name, onRemove: search.everyKind }}
    />
  );
}

/** A list to search, sort, and pick several from. The trash is one too. */
function FileList({
  files,
  search,
  empty,
  dates,
  pickable,
  actions,
  rowActions,
  icon,
  detail,
}: {
  files: CloudRow[];
  search: CloudSearch;
  /** Stands where the list would be when there are no files at all. */
  empty: ReactNode;
  /** What its dates say. */
  dates: string;
  pickable: boolean;
  /** For the picked ones. */
  actions?: (picked: CloudRow[], done: () => void) => ReactNode;
  rowActions?: (file: CloudRow) => ReactNode;
  icon: (file: CloudRow) => RemixiconComponentType;
  detail: (file: CloudRow) => string;
}) {
  const { sort, sortBy, pick, sorted } = useSort<CloudRow, By>(COLUMNS, "edited");
  // Picked in one part of the storage, so another part starts with none.
  const [picks, setPicks] = useState<{ kind?: Kind; keys: string[] }>({ keys: [] });
  const value = picks.kind === search.kind ? picks.keys : [];
  const setValue = (keys: string[]) => setPicks({ kind: search.kind, keys });
  const words = search.text.trim().toLowerCase();
  const shown = sorted(files.filter((file) => file.name.toLowerCase().includes(words)));
  // One that went or that a search hides is never part of what happens next.
  const picked = shown.filter(({ key }) => value.includes(key));
  const sorts: { value: By; label: string }[] = [
    { value: "edited", label: dates },
    { value: "name", label: "Name" },
    { value: "size", label: "Size" },
  ];
  return (
    <PickList
      className="grid gap-3"
      order={shown.map(({ key }) => key)}
      value={picked.map(({ key }) => key)}
      onValueChange={setValue}
    >
      <div className="flex min-h-8 flex-wrap items-center gap-2">
        {picked.length ? (
          <>
            <span role="status" className="mr-2 text-sm tabular-nums">
              {picked.length} selected
            </span>
            {actions?.(picked, () => setValue([]))}
            {picked.length < shown.length && (
              <Button
                size="lg"
                variant="ghost"
                className="sm:hidden"
                onClick={() => setValue(shown.map(({ key }) => key))}
              >
                Select All
              </Button>
            )}
            <Button size="lg" variant="ghost" onClick={() => setValue([])}>
              Clear
            </Button>
          </>
        ) : (
          <>
            <CloudSearchBox search={search} />
            <Select items={sorts} value={sort.by} onValueChange={(by) => by && pick(by)}>
              <SelectTrigger
                aria-label="Sort by"
                className="text-sm data-[size=default]:h-8 sm:hidden"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {sorts.map(({ value, label }) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </>
        )}
      </div>
      {!files.length ? (
        empty
      ) : shown.length ? (
        <table className="w-full table-fixed border-separate border-spacing-0 overflow-hidden rounded-xl bg-card text-left text-sm">
          <thead className="text-xs text-muted-fg max-sm:hidden">
            <tr>
              {pickable && (
                <th scope="col" className="w-10 pl-4 align-middle">
                  <PickAll aria-label="Select all" />
                </th>
              )}
              <SortHead by="name" sort={sort} onSort={sortBy} className="pl-3">
                Name
              </SortHead>
              <SortHead by="edited" sort={sort} onSort={sortBy} className="w-36 max-sm:hidden">
                {dates}
              </SortHead>
              <SortHead by="size" sort={sort} onSort={sortBy} className="w-24 max-sm:hidden">
                Size
              </SortHead>
              {rowActions && (
                <th scope="col" className="w-24 max-sm:w-20">
                  <span className="sr-only">Actions</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {shown.map((file) => {
              const Icon = icon(file);
              const name = (
                <>
                  <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-fg" />
                  <span className="grid min-w-0">
                    <span className="truncate font-medium">{file.name}</span>
                    <span className="truncate text-xs text-muted-fg tabular-nums">
                      {detail(file)}
                      <span className="sm:hidden">
                        {", "}
                        {size(file.bytes)}
                        {", "}
                        {file.when}
                      </span>
                    </span>
                  </span>
                </>
              );
              const box = "flex min-w-0 items-center gap-3 px-3 py-2.5";
              return (
                <tr
                  key={file.key}
                  className={cn(
                    "motion-hover hover:bg-accent/60 *:border-t max-sm:first:*:border-t-0",
                    value.includes(file.key) && "bg-accent",
                  )}
                >
                  {pickable && (
                    <td className="w-10 pl-4 align-middle">
                      <PickBox value={file.key} aria-label={`Select ${file.name}`} />
                    </td>
                  )}
                  <td className="p-0">
                    {file.href ? (
                      <a
                        href={file.href}
                        className={cn(
                          box,
                          "rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset",
                        )}
                      >
                        {name}
                      </a>
                    ) : (
                      <div className={box}>{name}</div>
                    )}
                  </td>
                  <td className="text-muted-fg max-sm:hidden">{file.when}</td>
                  <td className="text-muted-fg tabular-nums max-sm:hidden">{size(file.bytes)}</td>
                  {rowActions && (
                    <td className="w-24 pr-3 text-right max-sm:w-20 max-sm:pr-1 whitespace-nowrap">
                      {rowActions(file)}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <p className="p-6 text-center text-sm text-muted-fg">No matches</p>
      )}
    </PickList>
  );
}

const linkEnds = (files: CloudRow[]): ButtonConfirm | undefined => {
  const shared = files.filter((file) => file.shared);
  if (!shared.length) return;
  const [first] = shared;
  return {
    title: files.length === 1 ? `Move “${first!.name}” to the trash?` : "Move them to the trash?",
    description:
      shared.length === 1
        ? `The link to “${first!.name}” stops working, and restoring the project doesn't bring it back.`
        : `The links to ${shared.length} of them stop working, and restoring the projects doesn't bring them back.`,
    action: "Move to Trash",
  };
};

/** Someone's own projects, their teams', or the copies they share. Only their own can be deleted here. */
export function CloudFiles({
  files,
  ...list
}: {
  files: CloudRow[];
  search: CloudSearch;
  empty: ReactNode;
}) {
  const { busy, problem, trash } = useMany();
  const own = files.some(({ kind }) => kind !== "teams" && kind !== "shared");
  return (
    <div className="grid gap-3">
      <FieldError className="text-sm">{problem}</FieldError>
      <FileList
        {...list}
        files={files}
        dates="Last edited"
        pickable={own}
        icon={({ kind }) => ICONS[kind]}
        detail={({ kind, place, shared }) => place ?? `${TYPES[kind]}${shared ? ", shared" : ""}`}
        actions={(picked, done) => (
          <Button
            size="lg"
            variant="secondary"
            disabled={busy}
            confirm={linkEnds(picked)}
            onClick={() => void trash(picked).then(done)}
          >
            Move to Trash
          </Button>
        )}
        rowActions={
          own
            ? (file) => (
                <Button
                  size="icon-lg"
                  variant="ghost"
                  tooltip="Move to Trash"
                  aria-label={`Move ${file.name} to the trash`}
                  className="text-muted-fg"
                  disabled={busy}
                  confirm={linkEnds([file])}
                  onClick={() => void trash([file])}
                >
                  <RiDeleteBinLine />
                </Button>
              )
            : undefined
        }
      />
    </div>
  );
}

const forGood = (files: CloudRow[]): ButtonConfirm => ({
  title: files.length === 1 ? `Delete “${files[0]!.name}”?` : `Delete ${files.length} projects?`,
  description: "This can't be undone. Copies saved on a device stay.",
  action: "Delete",
});

export function TrashFiles({
  files,
  ...list
}: {
  files: CloudRow[];
  search: CloudSearch;
  empty: ReactNode;
}) {
  const { busy, problem, restore, deleteForever } = useMany();
  return (
    <div className="grid gap-3">
      <FieldError className="text-sm">{problem}</FieldError>
      <FileList
        {...list}
        files={files}
        dates="Time left"
        pickable
        icon={({ kind }) => ICONS[kind]}
        detail={({ kind, place }) => place ?? TYPES[kind]}
        actions={(picked, done) => (
          <>
            <Button
              size="lg"
              variant="secondary"
              disabled={busy}
              onClick={() => void restore(picked).then(done)}
            >
              Restore
            </Button>
            <Button
              size="lg"
              variant="destructive"
              disabled={busy}
              confirm={forGood(picked)}
              onClick={() => void deleteForever(picked).then(done)}
            >
              Delete…
            </Button>
          </>
        )}
        rowActions={(file) => (
          <>
            <Button
              size="icon-lg"
              variant="ghost"
              tooltip="Restore"
              aria-label={`Restore ${file.name}`}
              className="text-muted-fg"
              disabled={busy}
              onClick={() => void restore([file])}
            >
              <RiArrowGoBackLine />
            </Button>
            <Button
              size="icon-lg"
              variant="ghost"
              tooltip="Delete…"
              aria-label={`Delete ${file.name}…`}
              className="text-muted-fg"
              disabled={busy}
              confirm={forGood([file])}
              onClick={() => void deleteForever([file])}
            >
              <RiDeleteBinLine />
            </Button>
          </>
        )}
      />
    </div>
  );
}
