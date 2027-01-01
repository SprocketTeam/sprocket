import { DOMAIN } from "@sprocket/course";
import {
  RiAlertLine,
  RiArrowRightSLine,
  RiFileUploadLine,
  RiInformationLine,
  RiLoader4Line,
} from "@remixicon/react";
import {
  findExtension,
  PERMISSIONS,
  plural,
  trustOf,
  type Extension,
  type Permission,
} from "@sprocket/lang";
import { Alert, AlertDescription, AlertTitle } from "@sprocket/ui/chrome/alert";
import { Button } from "@sprocket/ui/chrome/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@sprocket/ui/chrome/collapsible";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@sprocket/ui/chrome/dialog";
import { FieldError, FieldLegend, FieldSet } from "@sprocket/ui/chrome/field";
import {
  FileInput,
  FileInputDropzone,
  FileInputList,
  FileInputTrigger,
} from "@sprocket/ui/chrome/file-input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@sprocket/ui/chrome/tabs";
import { rewardEarlyPunishLate, useAppForm, useFieldControlId } from "@sprocket/ui/form";
import type { AnyFieldApi } from "@tanstack/react-form";
import { useEffect, useState, type ReactNode } from "react";
import { openExtension } from "../editor/shell/dock/dock.ts";
import { useSetting } from "../settings.ts";
import { PermissionList } from "./PermissionList.tsx";
import { setInstalled } from "./store.ts";
import { PublisherName } from "./PublisherName.tsx";
import { ExtensionIcon, TrustBadge } from "../editor/sidebar/ExtensionsView.tsx";
import { store } from "../project/store.ts";
import {
  asksForMore,
  cancelInstall,
  catalogEntry,
  confirmInstallAll,
  firstParty,
  grantsOf,
  isReviewed,
  OUTSIDE_OFF,
  prepareFromFile,
  prepareFromUrl,
  setDisabled,
  setGrants,
  withDependencies,
  type PendingInstall,
} from "./installed.ts";
import {
  addRequest,
  importRequest,
  installRequest,
  reviewQueue,
  type AddRequest,
  type ImportTab,
  type ReviewRequest,
} from "./requests.ts";
import { DocsLink } from "../ui/DocsLink.tsx";
import { Hint } from "../ui/Hint.tsx";
import { useKept } from "../ui/useKept.ts";
import "./settings.ts";
import { contributionSummary } from "./contributionSummary.ts";
import {
  dependencyRows,
  dropPlan,
  neededBy,
  type DependencyRow,
  type PlannedDependency,
} from "./dependencies.ts";
import { isOlderVersion } from "./versions.ts";
import { cn } from "@sprocket/ui/lib/utils";

export function ExtensionDialogs() {
  return (
    <>
      <AddDialog />
      <InstallDialog />
      <ReviewDialog />
      <ImportDialog />
    </>
  );
}

const TRUST_TEXT = {
  approved:
    "Made and approved by Sprocket Team. It runs in the studio and only does what you allow here.",
  "built-in": "Built into Sprocket. It runs in the studio and only does what you allow here.",
  trusted:
    "Hosted and verified by Sprocket, though it may have been created by another developer. It runs in a sandbox, apart from the studio and your projects, and only does what you allow here.",
  unverified:
    "Sprocket hasn't checked this extension. It runs in a sandbox, apart from the studio and your projects, and only does what you allow here.",
};

interface ReviewProps {
  extension: Extension;
  title: string;
  submit: string;
  source?: { url: string; sha256?: string };
  initial?: Permission[];
  /** The installed version this one replaces. */
  replaces?: Extension;
  /** Imported from a file to run in the studio page: it gets everything it asks for. */
  unsandboxed?: boolean;
  dependencies?: PendingInstall["dependencies"];
  /** Downloads what it needs again. */
  onRetry?: () => Promise<void>;
  onSubmit: (
    granted: Permission[],
    all: Map<string, Permission[]>,
    picked: Set<string>,
  ) => void | Promise<void>;
  onCancel?: () => void;
}

const UNSANDBOXED_TEXT =
  "It runs in the studio itself, not in a sandbox, so it can do anything Sprocket can. The permissions below can't hold it back.";

// Dots in a field's name would be a path.
const fieldOf = (id: string, permission: Permission) => `${id.replaceAll(".", "/")}:${permission}`;
const pickOf = (id: string) => `pick:${id.replaceAll(".", "/")}`;

type Values = Record<string, boolean>;

const isPicked = (values: Values, plan: ReviewProps["dependencies"]) =>
  new Set([...(plan?.found.keys() ?? [])].filter((id) => values[pickOf(id)]));

function valuesFor({ extension, initial, unsandboxed, dependencies }: ReviewProps): Values {
  const values: Values = {};
  const locked = unsandboxed || !extension.granularPermissions;
  for (const p of extension.permissions)
    values[fieldOf(extension.id, p)] = locked || !initial || initial.includes(p);
  for (const { id, pending } of dependencies?.found.values() ?? []) {
    values[pickOf(id)] = false;
    for (const p of pending?.extension.permissions ?? []) values[fieldOf(id, p)] = true;
  }
  return values;
}

function ReviewForm(props: ReviewProps) {
  const { extension, title, submit, source, replaces, unsandboxed, dependencies, onRetry } = props;
  const { onSubmit, onCancel } = props;
  const [retrying, setRetrying] = useState(false);
  const trust = trustOf(extension);
  const locked = unsandboxed || !extension.granularPermissions;
  const form = useAppForm({
    defaultValues: valuesFor(props),
    onSubmit: async ({ value }) => {
      const allowed = (e: Extension) => e.permissions.filter((p) => value[fieldOf(e.id, p)]);
      const all = new Map([[extension.id, allowed(extension)]]);
      for (const { pending } of dependencies?.found.values() ?? [])
        if (pending) all.set(pending.extension.id, allowed(pending.extension));
      await onSubmit(allowed(extension), all, isPicked(value, dependencies));
    },
  });
  const permissions = (of: Extension, off?: boolean) =>
    of.permissions.length > 0 && (
      <FieldSet>
        <FieldLegend variant="label">Allow it to</FieldLegend>
        <form.Subscribe selector={(state) => state.values}>
          {(values) => (
            <PermissionList
              extension={of}
              granted={of.permissions.filter((p) => values[fieldOf(of.id, p)])}
              onChange={(next) => {
                for (const p of of.permissions)
                  form.setFieldValue(fieldOf(of.id, p), next.includes(p));
              }}
              disabled={off}
              disabledWhy={
                of === extension && unsandboxed
                  ? "It runs without the sandbox, so it gets all it asks for."
                  : of.granularPermissions
                    ? undefined
                    : "It asks for these together."
              }
            />
          )}
        </form.Subscribe>
      </FieldSet>
    );
  const retry =
    onRetry &&
    (() => {
      setRetrying(true);
      void onRetry().finally(() => setRetrying(false));
    });
  return (
    <form.AppForm>
      <form.Form className="flex min-h-0 flex-1 flex-col gap-0">
        <DialogHeader className="shrink-0 border-b px-5 py-4 pr-12">
          <div className="flex items-center gap-3">
            <ExtensionIcon extension={extension} />
            <div className="grid gap-0.5 text-left">
              <DialogTitle className="flex items-center gap-2">
                {title}
                <TrustBadge extension={extension} />
              </DialogTitle>
              <div className="text-xs text-muted-fg">
                <span className="inline-flex max-w-full items-center gap-1">
                  <PublisherName extension={extension} source={source} />
                  <span>
                    (<code>{extension.id}</code>)
                  </span>
                </span>
                {/* <span>v{extension.version}</span> */}
              </div>
            </div>
          </div>
        </DialogHeader>
        <div className="grid min-h-0 flex-1 content-start gap-5 overflow-auto px-5 py-4">
          <DialogDescription className="text-left">
            {unsandboxed
              ? UNSANDBOXED_TEXT
              : TRUST_TEXT[extension.builtIn && trust === "trusted" ? "approved" : trust]}
          </DialogDescription>
          {unsandboxed ? (
            <UnsandboxedWarning />
          ) : (
            trust === "unverified" && (
              <Alert>
                <RiAlertLine />
                <AlertTitle>Untrusted</AlertTitle>
                <AlertDescription>
                  {locked
                    ? "Only install extensions you trust. You can turn it off or uninstall it later."
                    : "Only allow what you need. You can take any of it back later in its Permissions."}
                </AlertDescription>
              </Alert>
            )
          )}
          {replaces && isOlderVersion(extension.version, replaces.version) && (
            <Alert>
              <RiAlertLine />
              <AlertTitle>Older version</AlertTitle>
              <AlertDescription>
                This is v{extension.version}, older than the installed v{replaces.version}.
              </AlertDescription>
            </Alert>
          )}
          <div className={REVIEW_COLUMNS}>
            {permissions(extension) || <p className="text-xs text-muted-fg">No permissions</p>}
            <ReviewFacts extension={extension} source={source} />
          </div>
          {dependencies && (
            <form.Subscribe selector={(state) => state.values}>
              {(values) => (
                <section className="grid gap-3">
                  <h3 className="text-sm font-medium">Dependencies</h3>
                  <ul className="grid gap-3">
                    {dependencyRows(dependencies, isPicked(values, dependencies)).map((row) => (
                      <DependencyReview
                        key={row.there.id}
                        row={row}
                        onRetry={row.there.retry ? retry : undefined}
                        retrying={retrying}
                        pick={
                          row.optional && (
                            <form.Field name={pickOf(row.there.id)}>
                              {(field) => (
                                <field.CheckboxField
                                  disabled={!row.included && !!row.there.problem}
                                  label="Install this too"
                                />
                              )}
                            </form.Field>
                          )
                        }
                      >
                        {row.there.pending &&
                          (permissions(row.there.pending.extension, !row.included) || (
                            <p className="text-xs text-muted-fg">No permissions</p>
                          ))}
                      </DependencyReview>
                    ))}
                  </ul>
                </section>
              )}
            </form.Subscribe>
          )}
        </div>
        <DialogFooter className="shrink-0 border-t px-5 py-3">
          <DialogClose render={<Button type="button" variant="outline" />} onClick={onCancel}>
            Cancel
          </DialogClose>
          <form.Subscribe
            selector={(state) => ({ busy: state.isSubmitting, values: state.values })}
          >
            {({ busy, values }) => {
              const { needed, problems } = dependencies
                ? neededBy(dependencies, isPicked(values, dependencies))
                : { needed: [], problems: [] };
              const more = needed.filter((there) => there.pending).length;
              const [first] = problems;
              return (
                <form.Submit
                  disabled={busy || retrying}
                  disabledWhy={first && `${first.name}: ${first.problem}`}
                >
                  {busy && <RiLoader4Line className="animate-spin" />}
                  {more > 0 ? `${submit} ${plural(more + 1, "Extension")}` : submit}
                </form.Submit>
              );
            }}
          </form.Subscribe>
        </DialogFooter>
      </form.Form>
    </form.AppForm>
  );
}

const REVIEW_SIZE =
  "flex max-h-[min(48rem,calc(100dvh-2rem))] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl";
const REVIEW_COLUMNS = "grid items-start gap-5 sm:grid-cols-[minmax(0,1fr)_14rem]";

function ReviewFacts({ extension, source }: Pick<ReviewProps, "extension" | "source">) {
  const summary = contributionSummary(extension);
  return (
    <div className="grid gap-4 text-xs">
      {summary.length > 0 && (
        <div className="grid gap-1">
          <span className="text-sm font-medium">It adds</span>
          <ul className="list-disc pl-4 text-muted-fg">
            {summary.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
      )}
      <div className="grid gap-1">
        <span className="text-sm font-medium">Version</span>
        <span className="text-muted-fg">{extension.version}</span>
      </div>
      {source && (
        <div className="grid gap-1">
          <span className="text-sm font-medium">From</span>
          <code className="break-all text-muted-fg">{source.url}</code>
          {source.sha256 && (
            <span className="text-muted-fg">
              SHA-256{" "}
              <Hint label={source.sha256}>
                <code>{source.sha256.slice(0, 16)}...</code>
              </Hint>
            </span>
          )}
        </div>
      )}
    </div>
  );
}

function dependencyStatus({ state, version, pending }: PlannedDependency<PendingInstall>) {
  if (state === "installed") return `Installed, v${version}`;
  if (state === "off") return `Installed, v${version}, but turned off`;
  if (state === "update") return `Updates from v${pending?.replaces?.version} to v${version}`;
  if (state === "install") return "Not installed yet";
  return "Can't be installed";
}

function DependencyReview({
  row: { there, optional },
  pick,
  retrying,
  onRetry,
  children,
}: {
  row: DependencyRow<PendingInstall>;
  pick: ReactNode;
  retrying: boolean;
  onRetry?: () => void;
  children: ReactNode;
}) {
  const extension = there.pending?.extension ?? catalogEntry(there.id)?.extension;
  return (
    <li className="grid gap-4 rounded-lg border p-4">
      <div className="flex flex-wrap items-center gap-3">
        {extension && <ExtensionIcon extension={extension} />}
        <div className="mr-auto grid min-w-0 gap-0.5">
          <span className="flex flex-wrap items-center gap-2 text-sm font-medium">
            {there.name}
            {extension && <TrustBadge extension={extension} />}
          </span>
          <span className="text-xs text-muted-fg">
            {extension && (
              <>
                <PublisherName
                  extension={extension}
                  source={there.pending?.source ?? catalogEntry(there.id)?.source}
                />
                {" · "}
              </>
            )}
            <code>{there.id}</code>
          </span>
        </div>
        <span className="text-xs text-muted-fg">
          {optional ? "Optional" : "Required"} · {dependencyStatus(there)}
        </span>
      </div>
      {there.problem && (
        <div className="flex flex-wrap items-center gap-3 text-xs text-destructive" role="alert">
          <span className="min-w-0 flex-1 wrap-break-word">{there.problem}</span>
          {onRetry && (
            <Button type="button" size="sm" variant="outline" disabled={retrying} onClick={onRetry}>
              {retrying && <RiLoader4Line className="animate-spin" />}
              Try Again
            </Button>
          )}
        </div>
      )}
      {pick}
      {there.pending && (
        <div className={REVIEW_COLUMNS}>
          {children}
          <ReviewFacts extension={there.pending.extension} source={there.pending.source} />
        </div>
      )}
    </li>
  );
}

async function addToProject({ id, onAdded }: AddRequest) {
  store.addExtension(id);
  // Let the studio take in the extension before anything uses its blocks.
  await new Promise(requestAnimationFrame);
  setInstalled(id, true);
  addRequest.set(null);
  onAdded?.();
}

function AddDialog() {
  const request = addRequest.useValue();
  const extension = request ? findExtension(request.id) : undefined;
  const reviewed = !!request && isReviewed(request.id);
  useEffect(() => {
    if (request && reviewed) void addToProject(request);
  }, [request, reviewed]);
  const declared = request && catalogEntry(request.id)?.extension;
  const open = !!request && !reviewed && !!declared;
  const shown = useKept(open ? request : null);
  const shownDeclared = shown && catalogEntry(shown.id)?.extension;
  return (
    <Dialog open={open} onOpenChange={(next) => !next && addRequest.set(null)}>
      <DialogContent className={REVIEW_SIZE}>
        {shown && shownDeclared && (
          <ReviewForm
            key={shown.id}
            extension={shownDeclared}
            title={`Add “${shownDeclared.name}”?`}
            submit="Add"
            initial={extension ? grantsOf(shown.id) : undefined}
            onSubmit={async (granted) => {
              if (request !== shown) return;
              setGrants(shown.id, granted);
              await addToProject(shown);
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function InstallDialog() {
  const pending = installRequest.useValue();
  const shown = useKept(pending);
  const [tries, setTries] = useState(0);
  const close = (p: PendingInstall) => {
    cancelInstall(p);
    installRequest.set(null);
  };
  return (
    <Dialog open={!!pending} onOpenChange={(next) => !next && pending && close(pending)}>
      <DialogContent className={REVIEW_SIZE}>
        {shown && (
          <ReviewForm
            key={`${shown.source.sha256}:${tries}`}
            extension={shown.extension}
            title={`${shown.replaces ? "Update" : "Install"} “${shown.extension.name}”?`}
            submit={shown.replaces ? "Update" : "Install"}
            source={shown.source}
            replaces={shown.replaces}
            initial={
              shown.replaces && !asksForMore(shown.extension, shown.replaces)
                ? grantsOf(shown.extension.id)
                : undefined
            }
            unsandboxed={shown.unsandboxed}
            dependencies={shown.dependencies}
            onRetry={async () => {
              const next = await withDependencies(shown);
              // Closed or replaced while it downloaded.
              if (installRequest.get() !== shown) return dropPlan(next.dependencies);
              installRequest.set(next);
              setTries((n) => n + 1);
            }}
            onCancel={() => pending === shown && cancelInstall(pending)}
            onSubmit={(_, all, picked) => {
              if (pending !== shown) return;
              const { extension } = pending;
              installRequest.set(null);
              const installed = confirmInstallAll(pending, all, picked);
              if (pending.settle) return pending.settle(true);
              for (const one of installed)
                if (one.blocks.length && all.get(one.id)?.includes("blocks"))
                  store.addExtension(one.id);
              openExtension(extension.id, extension.name);
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function ReviewDialog() {
  const queue = reviewQueue.useValue();
  const request: ReviewRequest | undefined = queue[0];
  const entry = request && catalogEntry(request.id);
  const next = () => reviewQueue.set(reviewQueue.get().slice(1));
  useEffect(() => {
    if (request && !entry) next();
  }, [request, entry]);
  const shown = useKept(entry ? request : null);
  const shownEntry = shown && catalogEntry(shown.id);
  const key = useKept(entry ? `${request.id}:${queue.length}` : null);
  return (
    <Dialog open={!!entry} onOpenChange={(open) => !open && next()}>
      <DialogContent className={REVIEW_SIZE}>
        {shown && shownEntry && (
          <ReviewForm
            key={key}
            extension={shownEntry.extension}
            title={`Permissions for “${shownEntry.extension.name}”`}
            submit="Save"
            source={shownEntry.source}
            initial={shown.proposed ?? grantsOf(shown.id)}
            onSubmit={(granted) => {
              if (request !== shown) return;
              setGrants(shown.id, granted);
              if (shown.enable) setDisabled(shown.id, false);
              next();
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

const UNSANDBOXED_CAN = [
  "Read, change, and delete every project in this environment",
  "Access your saved data and settings",
  "Steal your personal information and account credentials",
  `Use the network as you from ${DOMAIN}`,
  "See what you type and click in the studio",
  "Change how the studio looks and works",
];

/** What an extension can do outside the sandbox, so nobody turns it off without knowing. */
function UnsandboxedWarning() {
  return (
    <Alert variant="destructive">
      <RiAlertLine />
      <AlertTitle>Without the sandbox, extensions can</AlertTitle>
      <AlertDescription>
        <ul className="list-disc pl-4">
          {UNSANDBOXED_CAN.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        Only run files without the sandbox if you trust who made them.
      </AlertDescription>
    </Alert>
  );
}

/** What a sandboxed extension can do at most: only what its review allows. */
function SandboxedWarning() {
  return (
    <Alert>
      <RiInformationLine />
      <AlertTitle>Do you trust the author?</AlertTitle>
      <AlertDescription>
        Extensions can only reach your projects, data, and the network if you allow it. Anything you
        allow, they can misuse.
        <Collapsible>
          <CollapsibleTrigger className="group/allow mt-1 flex cursor-interactive items-center gap-0.5 text-fg underline-offset-4 hover:underline">
            What they can ask for
            <RiArrowRightSLine className="size-3.5 transition-transform group-aria-expanded/allow:rotate-90" />
          </CollapsibleTrigger>
          <CollapsibleContent>
            <ul className="mt-1 list-disc pl-4">
              {Object.values(PERMISSIONS).map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </CollapsibleContent>
        </Collapsible>
      </AlertDescription>
    </Alert>
  );
}

function ImportDialog() {
  const tab = importRequest.useValue();
  const shownTab = useKept(tab);
  const outside = useSetting("extensions.allowOutside");
  return (
    <Dialog open={!!tab} onOpenChange={(open) => !open && importRequest.set(null)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Import extension</DialogTitle>
          <DialogDescription>
            Extend Sprocket's functionality with a JavaScript/TypeScript extension file. You can
            review its permissions before installing it.{" "}
            <DocsLink page="extensions/first-extension">Make an extension</DocsLink>
          </DialogDescription>
        </DialogHeader>
        {shownTab && !outside && <FileForm />}
        {shownTab && outside && (
          <Tabs value={shownTab} onValueChange={(value) => importRequest.set(value as ImportTab)}>
            <TabsList className="w-full">
              <TabsTrigger value="file">File</TabsTrigger>
              <TabsTrigger value="url">URL</TabsTrigger>
            </TabsList>
            <TabsContent value="file">
              <FileForm />
            </TabsContent>
            <TabsContent value="url">
              <UrlForm />
            </TabsContent>
          </Tabs>
        )}
      </DialogContent>
    </Dialog>
  );
}

const failure = (error: unknown) =>
  error instanceof Error ? error.message : "It couldn't be imported.";

function review(pending: PendingInstall) {
  importRequest.set(null);
  installRequest.set(pending);
}

function UrlForm() {
  const outside = useSetting("extensions.allowOutside");
  const form = useAppForm({
    defaultValues: { url: "" },
    onSubmit: async ({ value, createValidationError }) => {
      try {
        review(await prepareFromUrl(value.url.trim()));
        return undefined;
      } catch (error) {
        return createValidationError({ fields: { url: failure(error) } });
      }
    },
  });
  return (
    <form.AppForm>
      <form.Form>
        <form.Field
          name="url"
          validators={[
            rewardEarlyPunishLate(({ value }: { value: string }) => {
              const url = value.trim();
              if (!url) return "Enter a URL";
              if (firstParty(url)) return undefined;
              try {
                const { protocol } = new URL(url);
                if (protocol !== "https:") return "Use an https:// URL";
                return outside ? undefined : OUTSIDE_OFF;
              } catch {
                return "Enter a URL, like https://extensions.ethen.net/helloworld.ts";
              }
            }),
          ]}
        >
          {(field) => (
            <field.TextField
              label="URL"
              autoFocus
              spellCheck={false}
              autoComplete="off"
              placeholder="https://extensions.ethen.net/..."
              className="font-mono"
            />
          )}
        </form.Field>
        <SandboxedWarning />
        <DialogFooter>
          <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
          <form.Submit>Continue</form.Submit>
        </DialogFooter>
      </form.Form>
    </form.AppForm>
  );
}

function FileForm() {
  const form = useAppForm({
    defaultValues: { file: null as File | null, unsandboxed: false },
    onSubmit: async ({ value, createValidationError }) => {
      try {
        review(await prepareFromFile(value.file!, { unsandboxed: value.unsandboxed }));
        return undefined;
      } catch (error) {
        return createValidationError({ fields: { file: failure(error) } });
      }
    },
  });
  return (
    <form.AppForm>
      <form.Form>
        <form.Field
          name="file"
          validators={[
            rewardEarlyPunishLate(({ value }: { value: File | null }) =>
              value ? undefined : "Choose a file",
            ),
          ]}
        >
          {(field) => (
            <field.Field>
              <FilePick field={field} />
              <field.Error />
            </field.Field>
          )}
        </form.Field>
        <form.Field name="unsandboxed">
          {(field) => (
            <field.CheckboxField
              label="Run without sandbox"
              // description="Runs it in the studio itself, like Sprocket's code. It can do anything Sprocket can, so only use it if you trust who made it. Seriously, don't use this unless you know what you're doing."
            />
          )}
        </form.Field>
        <form.Subscribe selector={(state) => state.values.unsandboxed}>
          {(unsandboxed) => (unsandboxed ? <UnsandboxedWarning /> : <SandboxedWarning />)}
        </form.Subscribe>
        <DialogFooter>
          <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
          <form.Submit>Continue</form.Submit>
        </DialogFooter>
      </form.Form>
    </form.AppForm>
  );
}

const SCRIPT_FILES = ".ts,.mts,.js,.mjs,text/javascript";

function FilePick({ field }: { field: AnyFieldApi }) {
  const file = field.value as File | null;
  const [refused, setRefused] = useState<string>();
  const pick = (next: File | null) => {
    setRefused(undefined);
    field.handleChange(next);
    field.handleBlur();
  };
  return (
    <>
      <FileInput
        accept={SCRIPT_FILES}
        value={file ? [file] : []}
        onValueChange={([next]) => pick(next ?? null)}
        onReject={([first]) =>
          setRefused(
            first &&
              `${first.file.name} isn't an extension. Choose a .ts, .mts, .js, or .mjs file.`,
          )
        }
      >
        <FileInputDropzone className={cn("gap-0.5", file && "hidden")}>
          <FileInputTrigger id={useFieldControlId(field)}>
            <RiFileUploadLine /> Choose File…
          </FileInputTrigger>
          or drop it here
        </FileInputDropzone>
        <FileInputList aria-label="File" />
      </FileInput>
      {refused && <FieldError>{refused}</FieldError>}
    </>
  );
}
