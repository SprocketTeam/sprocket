import {
  CORE_EXTENSIONS,
  extensionAllowed,
  extensions,
  isProjectExtension,
  qualifyFeatures,
  trustedWorkspace,
  manifestFingerprint,
  missingRuntimePermissions,
  registerExtension,
  RUNTIME_PERMISSIONS,
  scopedNetworkInfo,
  unregisterExtension,
  withGrants,
  type BlockBehavior,
  type Extension,
  type ExtensionDependency,
  type ExtensionManifest,
  type ExtensionPlatform,
  type Permission,
} from "@sprocket/lang";
import { useSyncExternalStore } from "react";
import { defineExtensionBlocks } from "./blockHook.ts";
import { NETWORKING, NETWORKING_DEVTOOLS } from "../networking/ids.ts";
import { BUILT_INS } from "./builtIns.ts";
import { isDesktop } from "../desktop/platform.ts";
import { createClient } from "./client.ts";
import { disconnect, Endpoint, setGrants as setHostGrants, syncContributions } from "./host.ts";
import {
  dependencySource,
  dropPlan,
  neededBy,
  planDependencies,
  type DependencyPlan,
} from "./dependencies.ts";
import { versionInRange } from "./versions.ts";
import { forgetLinks } from "./owned.ts";
import {
  currentWorkspace,
  onWorkspaceChange,
  setContributedWorkspaces,
  type ContributedWorkspace,
  type CurrentWorkspace,
} from "../editor/shell/workspaces.ts";
import { store } from "../project/store.ts";
import { setExtensionSources } from "../project/files.ts";
import { definedPoints, permissionInfo as pointPermissionInfo } from "./points.ts";
import type { LoadStep } from "../loading.ts";
import { clearActivity, record } from "./activity.ts";
import { forgetGrantRecord, grantRecord, saveGrantRecord } from "./grants.ts";
import { forgetStorage, loadSandboxed, stopSandbox, type SandboxHandle } from "./sandbox.ts";
import { setDeniedCheck } from "./denied.ts";
import { emit } from "../listeners.ts";
import { isRecord } from "../isRecord.ts";
import { toJavaScript } from "./typescript.ts";
import { getSetting, onSettingsChange } from "../settings.ts";

const KEY = "sprocket:extensions";
const SOURCES_KEY = "sprocket:extension-sources";

interface Installed {
  id: string;
  url: string;
  source: string;
  sha256?: string;
  manifest?: ExtensionManifest;
  fingerprint?: string;
  installedAt?: number;
  updatedAt?: number;
  /** Imported from a file to run in the studio page, outside the sandbox. */
  unsandboxed?: boolean;
}

export interface Source {
  url: string;
  sha256?: string;
  installedAt?: number;
  updatedAt?: number;
  /** The code's size in bytes. */
  size?: number;
}

export interface CatalogEntry {
  extension: Extension;
  source?: Source;
  running: boolean;
  problem?: string;
  unsandboxed?: boolean;
}

function saved(): Installed[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]") as Installed[];
  } catch {
    return [];
  }
}

function save(list: Installed[]) {
  localStorage.setItem(KEY, JSON.stringify(list));
}

/** Code served by Sprocket's own site is reviewed and shipped with it, whoever wrote it. Everything else is unverified. */
export function firstParty(url: string) {
  if (url.startsWith("/") && !url.startsWith("//")) return true;
  try {
    return new URL(url).origin === location.origin;
  } catch {
    return false;
  }
}

const byteSize = (text: string) => new TextEncoder().encode(text).length;

async function sha256(text: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function manifestOf(extension: Extension): ExtensionManifest {
  const {
    id,
    name,
    version,
    publisher,
    description,
    repository,
    readme,
    changelog,
    color,
    module,
    granularPermissions,
    hosts,
  } = extension;
  return {
    id,
    name,
    version,
    publisher,
    description,
    ...(repository && { repository }),
    ...(readme !== undefined && { readme }),
    ...(changelog !== undefined && { changelog }),
    ...(color && { color }),
    ...(module && { module }),
    permissions: extension.permissions,
    ...(granularPermissions && { granularPermissions }),
    ...(hosts && { hosts }),
    ...(extension.platforms && { platforms: extension.platforms }),
    ...(extension.dependencies && { dependencies: extension.dependencies }),
    contributes: extension.contributes,
    ...(extension.contributionPoints && { contributionPoints: extension.contributionPoints }),
  };
}

const fromManifest = (manifest: ExtensionManifest, url: string): Extension => ({
  ...manifest,
  module: manifest.module ?? "",
  blocks: manifest.contributes.blocks ?? [],
  behaviors: {},
  builtIn: false,
  trusted: firstParty(url),
});

const PLATFORM: ExtensionPlatform = isDesktop() ? "desktop" : "web";

/** Available in this studio: the web one or the desktop app. */
export const runsHere = (extension: Pick<ExtensionManifest, "platforms">) =>
  !extension.platforms || extension.platforms.includes(PLATFORM);

export const NOT_HERE =
  PLATFORM === "desktop"
    ? "It isn't available in the desktop app."
    : "It's only available in the desktop app.";

const catalog = new Map<string, CatalogEntry>(
  BUILT_INS.filter(runsHere).map((extension) => [extension.id, { extension, running: true }]),
);

const listeners = new Set<() => void>();
let active = extensions();
let entries = [...catalog.values()];
function changed() {
  active = extensions();
  entries = [...catalog.values()];
  emit(listeners);
}

/** Tools for another extension, on wherever that one is. */
const TOOLS_FOR: Record<string, string> = { [NETWORKING_DEVTOOLS]: NETWORKING };

export const isListed = (entry: CatalogEntry) => !entry.extension.unlisted;

export const isDisabled = (id: string) =>
  !catalog.get(id)?.extension.required && !!grantRecord(TOOLS_FOR[id] ?? id)?.disabled;

/** Has the user looked over its permissions here? Built-ins work before then. */
export const isReviewed = (id: string) => !!grantRecord(id)?.reviewedAt;

export function grantsOf(id: string): Permission[] {
  const entry = catalog.get(id);
  if (!entry) return [];
  const record = grantRecord(id);
  if (record?.disabled) return [];
  const declared = entry.extension.permissions;
  if (!entry.extension.granularPermissions) return declared;
  const granted = record?.granted ?? [];
  return declared.filter((p) => granted.includes(p));
}

export function useGrants(id: string): { granted: Permission[]; disabled: boolean } {
  const key = useSyncExternalStore(
    subscribe,
    () => `${isDisabled(id)}|${grantsOf(id).join(",")}`,
    () => "",
  );
  const [disabled, list = ""] = key.split("|");
  return { disabled: disabled === "true", granted: list ? (list.split(",") as Permission[]) : [] };
}

export function missingPermissions(id: string): Permission[] {
  const extension = catalog.get(id)?.extension;
  return extension ? missingRuntimePermissions(extension, grantsOf(id)) : [];
}

/** Plain words for a permission, including points defined by extensions that are off. */
export const permissionInfo = (permission: Permission, extension?: ExtensionManifest) =>
  permission === "network" && extension?.hosts
    ? scopedNetworkInfo(extension.hosts)
    : pointPermissionInfo(permission, [...extensions(), ...entries.map((e) => e.extension)]);

const RISK_ORDER = { high: 0, medium: 1, low: 2 };

/** High-risk permissions first, otherwise in the manifest's order. */
export const byRisk = (permissions: readonly Permission[], extension?: ExtensionManifest) =>
  permissions.toSorted(
    (a, b) =>
      RISK_ORDER[permissionInfo(a, extension).risk] - RISK_ORDER[permissionInfo(b, extension).risk],
  );

export const deniedMessage = (extension: Extension, missing: Permission[]) =>
  `${extension.name} isn't allowed to ${missing.map((p) => permissionInfo(p, extension).action.toLowerCase()).join(" or ")}. Allow it in Extensions.`;

setDeniedCheck((id, extension) => {
  const missing = missingPermissions(id);
  return missing.length ? deniedMessage(extension, missing) : undefined;
});

/** Built-ins run in the studio, so their blocks check and log permissions here instead of in a sandbox. */
function guarded(extension: Extension, granted: Permission[]): Extension {
  const missing = missingRuntimePermissions(extension, granted);
  const permission = extension.permissions.find((p) => RUNTIME_PERMISSIONS.includes(p)) ?? "blocks";
  // A game can run a block thousands of times a second, so each is logged at most once a second.
  const noted = new Map<string, number>();
  const note = (action: string) => {
    const now = Date.now();
    if (now - (noted.get(action) ?? 0) < 1000) return;
    noted.set(action, now);
    record(
      extension.id,
      { action, permission, outcome: missing.length ? "blocked" : "allowed" },
      { quiet: true },
    );
  };
  const behaviors = Object.fromEntries(
    Object.entries(extension.behaviors).map(([opcode, behavior]): [string, BlockBehavior] => [
      opcode,
      {
        ...behavior,
        ...(behavior.run && {
          run: (context) => {
            note(`Ran “${opcode}”`);
            if (missing.length) throw new Error(deniedMessage(extension, missing));
            return behavior.run!(context);
          },
        }),
        ...(behavior.listen && {
          listen: (fields, fire, host) => {
            note(`Started “${opcode}”`);
            return missing.length ? () => {} : behavior.listen!(fields, fire, host);
          },
        }),
      },
    ]),
  );
  return { ...extension, behaviors };
}

/** Starts a built-in's code with the same client and host a sandboxed extension talks to. */
function activate(extension: Extension) {
  if (!extension.activate) return;
  // Messages go through structured clones, so a built-in can't share objects with the studio.
  const endpoint = new Endpoint(manifestOf(extension), (message) =>
    queueMicrotask(() => client.receive(structuredClone(message))),
  );
  const client = createClient((message) =>
    queueMicrotask(() => endpoint.receive(structuredClone(message))),
  );
  endpoint.adopt();
  // Its grants arrive as a message; it needs them before its first line runs.
  client.receive({ type: "grant", permissions: grantsOf(extension.id) });
  extension.activate(client.api);
}

/** A workspace keeps out the editor extensions it doesn't list; they keep running, unseen. Only a lesson leaves out blocks. */
function keptOut(id: string, current: CurrentWorkspace) {
  if (extensionAllowed(current.features, id, current.from)) return false;
  const extension = catalog.get(id)?.extension;
  return current.kind === "project" || !extension || !isProjectExtension(extension);
}

/** Workspaces from running extensions allowed to add them; only trusted ones keep a lock. */
function contributed(): ContributedWorkspace[] {
  const list: ContributedWorkspace[] = [];
  for (const [id, entry] of catalog) {
    if (!entry.running || isDisabled(id)) continue;
    const allowed = withGrants(entry.extension, grantsOf(id));
    for (const item of allowed.contributes.workspaces ?? []) {
      const { workspace } = trustedWorkspace(entry.extension, qualifyFeatures(item, id));
      list.push({ ...workspace, extension: id, extensionName: entry.extension.name });
    }
  }
  return list;
}

function refresh() {
  setContributedWorkspaces(contributed());
  const current = currentWorkspace();
  for (const [id, entry] of catalog) {
    const granted = grantsOf(id);
    setHostGrants(id, granted);
    const off = !entry.running || isDisabled(id);
    if (entry.extension.builtIn && entry.extension.activate) {
      if (off) {
        disconnect(id);
        if (activated.has(id)) entry.extension.deactivate?.();
      } else if (!activated.has(id)) {
        activated.add(id);
        activate(entry.extension);
      }
      if (off) activated.delete(id);
    }
    if (off || keptOut(TOOLS_FOR[id] ?? id, current)) {
      unregisterExtension(id);
      continue;
    }
    const allowed = withGrants(entry.extension, granted);
    const extension = entry.extension.builtIn ? guarded(allowed, granted) : allowed;
    registerExtension(extension);
    defineExtensionBlocks(extension);
  }
  changed();
  syncContributions();
}

const activated = new Set<string>();

if (typeof window !== "undefined") {
  refresh();
  const signature = () => {
    const { key, from, features } = currentWorkspace();
    return `${key}|${from}|${JSON.stringify(features.extensions)}`;
  };
  let workspace = signature();
  const follow = () => {
    if (signature() === workspace) return;
    workspace = signature();
    refresh();
  };
  store.subscribe(follow);
  onWorkspaceChange(follow);
}

export function setGrants(id: string, granted: Permission[]) {
  const before = grantsOf(id);
  const declared = catalog.get(id)?.extension.permissions ?? [];
  saveGrantRecord(id, {
    ...grantRecord(id),
    granted: declared.filter((p) => granted.includes(p)),
    reviewedAt: Date.now(),
  });
  const after = grantsOf(id);
  for (const p of after.filter((p) => !before.includes(p)))
    record(id, {
      action: `You allowed it to ${permissionInfo(p).action.toLowerCase()}`,
      permission: p,
      outcome: "info",
    });
  for (const p of before.filter((p) => !after.includes(p)))
    record(id, {
      action: `You took back “${permissionInfo(p).action}”`,
      permission: p,
      outcome: "info",
    });
  refresh();
}

export function setDisabled(id: string, disabled: boolean) {
  const entry = catalog.get(id);
  if (!entry || entry.extension.required || isDisabled(id) === disabled) return;
  const granted = grantRecord(id)?.granted ?? grantsOf(id);
  saveGrantRecord(id, { ...grantRecord(id), granted, disabled });
  record(id, { action: disabled ? "You turned it off" : "You turned it on", outcome: "info" });
  if (entry.extension.builtIn) return refresh();
  if (disabled) {
    stopSandbox(id);
    catalog.set(id, { ...entry, running: false });
    return refresh();
  }
  const installed = saved().find((i) => i.id === id);
  if (installed) void startInstalled(installed).then(refresh);
}

/** Points defined by every extension here, on or off, so an import's items are checked if it can be. */
const knownPoints = () =>
  definedPoints([...catalog.values()].map((e) => e.extension)).map((p) => p.point);

export interface PendingInstall {
  /** Set when something waits on the answer, like opening a linked project; the dialog then only installs. */
  settle?: (installed: boolean) => void;
  extension: Extension;
  source: Source;
  replaces?: Extension;
  handle: SandboxHandle;
  code: string;
  unsandboxed: boolean;
  /** What it needs, downloaded to be looked at but not installed. */
  dependencies?: DependencyPlan<PendingInstall>;
}

export const outsideAllowed = () => getSetting("extensions.allowOutside");

export const OUTSIDE_OFF = "Outside extensions are off. Turn them on in Settings > Danger Zone.";

/** Picked from the computer, not downloaded: the outside-extensions setting doesn't cover it. */
export function fromFile(url: string) {
  if (firstParty(url)) return false;
  try {
    return !/^https?:$/.test(new URL(url).protocol);
  } catch {
    return true;
  }
}

/** URL imports from other sites need the setting; files and Sprocket's own don't. */
const blockedOutside = (url: string) => !firstParty(url) && !fromFile(url) && !outsideAllowed();

const shelf = {
  find(id: string) {
    const entry = catalog.get(id);
    const extension = entry?.extension ?? CORE_EXTENSIONS.find((e) => e.id === id);
    return extension && { extension, off: isDisabled(id), url: entry?.source?.url };
  },
  prepare: (url: string) => download(url),
};

/** Looks at what it needs, again after a download failed. */
export async function withDependencies(pending: PendingInstall): Promise<PendingInstall> {
  dropPlan(pending.dependencies);
  const { dependencies: _, ...rest } = pending;
  if (!pending.extension.dependencies?.length) return rest;
  return { ...rest, dependencies: await planDependencies(pending, shelf, location.href) };
}

/** The extension here that a dependency asks for, if its version fits. */
export function dependencyHere({ id, version }: ExtensionDependency): Extension | undefined {
  const here = shelf.find(id)?.extension;
  return here && versionInRange(here.version, version) ? here : undefined;
}

export const missingDependencies = (extension: Extension) =>
  (extension.dependencies ?? []).filter((d) => !d.optional && !dependencyHere(d));

/** Starts installing one thing that an installed extension needs; it still has to be reviewed. */
export async function prepareDependency(
  extension: Extension,
  { id, version, source }: ExtensionDependency,
): Promise<PendingInstall> {
  const from = catalog.get(extension.id)?.source?.url ?? "";
  const url = source && dependencySource(source, from, location.href);
  if (!url) throw new Error(`Nothing says where to get ${id}.`);
  const pending = await download(url);
  const { extension: got } = pending;
  if (got.id !== id || !versionInRange(got.version, version)) {
    pending.handle.stop();
    throw new Error(`${url} has ${got.id} v${got.version}, not ${id} ${version}.`);
  }
  return withDependencies(pending);
}

export const prepareFromUrl = async (url: string) => withDependencies(await download(url));

async function download(url: string): Promise<PendingInstall> {
  if (!firstParty(url) && !outsideAllowed()) throw new Error(OUTSIDE_OFF);
  const response = await fetch(url, { credentials: "omit" });
  if (!response.ok) throw new Error(`Couldn't download it (${response.status}).`);
  return prepare(url, await response.text());
}

export async function prepareFromFile(
  file: File,
  { unsandboxed = false } = {},
): Promise<PendingInstall> {
  return withDependencies(await prepare(file.name, await file.text(), unsandboxed));
}

async function prepare(url: string, code: string, unsandboxed = false): Promise<PendingInstall> {
  // Only a file someone picked themselves may run outside the sandbox.
  if (unsandboxed && !fromFile(url)) throw new Error("Only a file can run without the sandbox.");
  const handle = await loadSandboxed(await toJavaScript(url, code), knownPoints(), {
    unsandboxed,
  });
  const { extension } = handle;
  if (!runsHere(extension)) {
    handle.stop();
    throw new Error(NOT_HERE);
  }
  if (
    catalog.get(extension.id)?.extension.builtIn ||
    CORE_EXTENSIONS.some((e) => e.id === extension.id)
  ) {
    handle.stop();
    throw new Error(`${extension.name} is built in already.`);
  }
  for (const point of extension.contributionPoints ?? []) {
    const owner = definedPoints([...catalog.values()].map((e) => e.extension)).find(
      (p) => p.point.id === point.id && p.extension.id !== extension.id,
    );
    if (owner) {
      handle.stop();
      throw new Error(`${owner.extension.name} already defines \`${point.id}\`.`);
    }
  }
  return {
    extension: { ...extension, trusted: firstParty(url) },
    source: { url, sha256: await sha256(code), size: byteSize(code) },
    replaces: catalog.get(extension.id)?.extension,
    handle,
    code,
    unsandboxed,
  };
}

/** Installs it alone. What it needs isn't installed without someone agreeing to it. */
export function confirmInstall(pending: PendingInstall, granted: Permission[]) {
  dropPlan(pending.dependencies);
  install(pending, granted);
}

/** Installs it and what it needs, with what the person allowed each one. Returns what was installed. */
export function confirmInstallAll(
  { dependencies, ...pending }: PendingInstall,
  granted: ReadonlyMap<string, Permission[]>,
  picked: ReadonlySet<string>,
): Extension[] {
  const { needed } = dependencies ? neededBy(dependencies, picked) : { needed: [] };
  const all = [...needed.flatMap((there) => there.pending ?? []), pending];
  for (const { pending: other } of dependencies?.found.values() ?? [])
    if (other && !all.includes(other)) other.handle.stop();
  for (const one of all) install(one, granted.get(one.extension.id) ?? []);
  return all.map((one) => one.extension);
}

function install(pending: PendingInstall, granted: Permission[]) {
  const { extension, source, code, handle, unsandboxed } = pending;
  handle.adopt();
  const now = Date.now();
  const installedAt = pending.replaces
    ? (saved().find((i) => i.id === extension.id)?.installedAt ?? now)
    : now;
  const updatedAt = pending.replaces ? now : undefined;
  catalog.set(extension.id, {
    extension,
    source: { ...source, installedAt, ...(updatedAt && { updatedAt }) },
    running: true,
    ...(unsandboxed && { unsandboxed }),
  });
  const manifest = manifestOf(extension);
  save([
    ...saved().filter((i) => i.id !== extension.id),
    {
      id: extension.id,
      url: source.url,
      source: code,
      sha256: source.sha256,
      manifest,
      fingerprint: manifestFingerprint(manifest),
      installedAt,
      ...(updatedAt && { updatedAt }),
      ...(unsandboxed && { unsandboxed }),
    },
  ]);
  record(extension.id, {
    action: `${pending.replaces ? "Updated to" : "Installed"} v${extension.version} from ${source.url}`,
    outcome: "info",
  });
  saveGrantRecord(extension.id, { granted: [] });
  // Outside the sandbox nothing could hold it back, so it isn't asked.
  setGrants(extension.id, unsandboxed ? extension.permissions : granted);
}

export const cancelInstall = (pending: PendingInstall) => {
  dropPlan(pending.dependencies);
  pending.handle.stop();
  pending.settle?.(false);
};

function readSources(): Record<string, string> {
  try {
    const kept = JSON.parse(localStorage.getItem(SOURCES_KEY) ?? "{}") as unknown;
    return isRecord(kept)
      ? Object.fromEntries(
          Object.entries(kept).filter((e): e is [string, string] => typeof e[1] === "string"),
        )
      : {};
  } catch {
    return {};
  }
}

/** Where an extension comes from, also after it was uninstalled, so projects that use it can get it back. */
export function sourceOf(id: string): string | undefined {
  const url = catalog.get(id)?.source?.url;
  if (url) return fromFile(url) ? undefined : new URL(url, location.href).href;
  return readSources()[id];
}

setExtensionSources(sourceOf);

/** Imported from a URL, not a file, so it can be fetched again. */
export function reloadable(id: string) {
  const url = catalog.get(id)?.source?.url;
  if (!url || catalog.get(id)?.extension.builtIn) return false;
  if (firstParty(url)) return true;
  try {
    return /^https?:$/.test(new URL(url).protocol);
  } catch {
    return false;
  }
}

export type ReloadResult =
  | { kind: "unchanged" }
  | { kind: "reloaded" }
  | { kind: "review"; pending: PendingInstall };

/** Whether a new version asks for a permission or a site that the installed one didn't. */
export function asksForMore(
  next: Pick<ExtensionManifest, "permissions" | "hosts">,
  was: Pick<ExtensionManifest, "permissions" | "hosts">,
) {
  if (next.permissions.some((p) => !was.permissions.includes(p))) return true;
  return !!was.hosts && (!next.hosts || next.hosts.some((host) => !was.hosts!.includes(host)));
}

/** An update that can go in without asking: it wants nothing new, and nothing else has to be installed. */
function needsNoReview({ extension, dependencies }: PendingInstall, was?: ExtensionManifest) {
  if (!was || isDisabled(extension.id) || asksForMore(extension, was)) return false;
  if (!dependencies) return true;
  const { needed, problems } = neededBy(dependencies, new Set());
  return !problems.length && !needed.some((there) => there.pending);
}

/**
 * Fetches it again. New code with the same manifest swaps in place, and a new manifest that asks for
 * nothing more is installed with what was allowed before. Anything else needs a review.
 */
export async function reload(
  id: string,
  /** The SHA-256 of a version that was turned down, to leave alone. */
  declined?: string,
): Promise<ReloadResult> {
  const installed = saved().find((i) => i.id === id);
  if (!installed || !reloadable(id)) throw new Error("It wasn't imported from a URL.");
  const { url } = installed;
  if (blockedOutside(url)) throw new Error(OUTSIDE_OFF);
  const response = await fetch(url, { credentials: "omit", cache: "no-store" });
  if (!response.ok) throw new Error(`Couldn't download it (${response.status}).`);
  const code = await response.text();
  const hash = await sha256(code);
  const entry = catalog.get(id);
  if (hash === declined) return { kind: "unchanged" };
  if (hash === installed.sha256 && entry?.running && !entry.problem) return { kind: "unchanged" };
  const pending = await prepare(url, code);
  if (pending.extension.id !== id) {
    pending.handle.stop();
    throw new Error(`Its id changed to \`${pending.extension.id}\`. Import it as a new extension.`);
  }
  if (manifestFingerprint(manifestOf(pending.extension)) !== installed.fingerprint) {
    const planned = await withDependencies(pending);
    if (!needsNoReview(planned, installed.manifest)) return { kind: "review", pending: planned };
    confirmInstall(planned, grantsOf(id));
    return { kind: "reloaded" };
  }
  const updatedAt = hash === installed.sha256 ? installed.updatedAt : Date.now();
  if (isDisabled(id)) {
    pending.handle.stop();
    if (entry)
      catalog.set(id, {
        ...entry,
        source: { ...entry.source!, sha256: hash, size: byteSize(code), updatedAt },
      });
  } else {
    pending.handle.adopt();
    catalog.set(id, {
      extension: pending.extension,
      source: {
        url,
        sha256: hash,
        installedAt: installed.installedAt,
        updatedAt,
        size: byteSize(code),
      },
      running: true,
    });
  }
  save(saved().map((i) => (i.id === id ? { ...i, source: code, sha256: hash, updatedAt } : i)));
  record(id, { action: `Reloaded from ${url}`, outcome: "info" });
  refresh();
  return { kind: "reloaded" };
}

/** Starts it again from the code it was installed with. */
export async function restart(id: string) {
  const installed = saved().find((i) => i.id === id);
  if (!installed || isDisabled(id)) return;
  stopSandbox(id);
  const entry = catalog.get(id);
  if (entry) catalog.set(id, { ...entry, running: false });
  await startInstalled(installed);
  record(id, { action: "You reloaded it", outcome: "info" });
  refresh();
}

/** Takes it off the editor. Projects that use it still list it, and work again once it's back. */
export function uninstall(id: string) {
  const url = sourceOf(id);
  if (url)
    try {
      localStorage.setItem(SOURCES_KEY, JSON.stringify({ ...readSources(), [id]: url }));
    } catch {
      // Then projects only say its id.
    }
  stopSandbox(id);
  forgetStorage(id);
  forgetGrantRecord(id);
  clearActivity(id);
  forgetLinks(id);
  catalog.delete(id);
  unregisterExtension(id);
  save(saved().filter((i) => i.id !== id));
  changed();
}

async function startInstalled(installed: Installed) {
  const { id, url } = installed;
  const source: Source = {
    url,
    sha256: installed.sha256,
    installedAt: installed.installedAt,
    updatedAt: installed.updatedAt,
    size: byteSize(installed.source),
  };
  const reviewed = installed.manifest && fromManifest(installed.manifest, url);
  const unsandboxed = !!installed.unsandboxed && fromFile(url);
  const flags = unsandboxed ? { unsandboxed } : {};
  if (isDisabled(id) && reviewed) {
    catalog.set(id, { extension: reviewed, source, running: false, ...flags });
    return;
  }
  if (blockedOutside(url)) {
    if (reviewed)
      catalog.set(id, { extension: reviewed, source, running: false, problem: OUTSIDE_OFF });
    return;
  }
  if (reviewed && !runsHere(reviewed)) {
    catalog.set(id, { extension: reviewed, source, running: false, ...flags, problem: NOT_HERE });
    return;
  }
  try {
    const handle = await loadSandboxed(await toJavaScript(url, installed.source), knownPoints(), {
      unsandboxed,
    });
    const extension = { ...handle.extension, trusted: firstParty(url) };
    if (extension.id !== id) throw new Error("Its id changed since it was installed.");
    const fingerprint = manifestFingerprint(extension);
    if (installed.fingerprint && installed.fingerprint !== fingerprint) {
      handle.stop();
      catalog.set(id, {
        extension: reviewed ?? extension,
        source,
        running: false,
        ...flags,
        problem:
          "It asks for different things than when you reviewed it, so it's stopped. Uninstall it and import it again to review it.",
      });
      return;
    }
    if (!installed.fingerprint) {
      const manifest = manifestOf(extension);
      save(
        saved().map((i) =>
          i.id === id ? { ...i, manifest, fingerprint: manifestFingerprint(manifest) } : i,
        ),
      );
    }
    handle.adopt();
    catalog.set(id, { extension, source, running: true, ...flags });
  } catch (error) {
    if (reviewed)
      catalog.set(id, {
        extension: reviewed,
        source,
        running: false,
        ...flags,
        problem: error instanceof Error ? error.message : "It couldn't start.",
      });
  }
}

let starting: Promise<void>[] | undefined;

function start() {
  starting ??= saved().map((installed) => startInstalled(installed).then(refresh));
  return starting;
}

let allowed = outsideAllowed();
if (typeof window !== "undefined") {
  const stop = onSettingsChange(() => {
    if (allowed === outsideAllowed()) return;
    allowed = outsideAllowed();
    for (const installed of saved()) {
      if (firstParty(installed.url) || fromFile(installed.url)) continue;
      const entry = catalog.get(installed.id);
      if (!allowed && entry?.running) {
        stopSandbox(installed.id);
        catalog.set(installed.id, { ...entry, running: false, problem: OUTSIDE_OFF });
      } else if (allowed && !entry?.running) void startInstalled(installed).then(refresh);
    }
    refresh();
  });
  import.meta.hot?.dispose(stop);
}

export function extensionsReady(): Promise<void> {
  return Promise.all(start()).then(() => undefined);
}

export function extensionSteps(): LoadStep[] {
  const all = start();
  return all.map((ready, i) => [`Starting extensions (${i + 1}/${all.length})`, () => ready]);
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

export function useExtensions(): Extension[] {
  return useSyncExternalStore(
    subscribe,
    () => active,
    () => active,
  );
}

export function useCatalog(): CatalogEntry[] {
  return useSyncExternalStore(
    subscribe,
    () => entries,
    () => entries,
  );
}

export const catalogEntry = (id: string) => catalog.get(id);

export const catalogEntries = () => entries;

export function onExtensionsChange(listener: () => void) {
  return subscribe(listener);
}
