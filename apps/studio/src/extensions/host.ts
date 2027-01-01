import {
  MESSAGE_PERMISSION,
  parseSandboxMessage,
  type ExtensionManifest,
  type FileTestResult,
  hostAllowed,
  type Permission,
  type SandboxMessage,
  type WorkspaceSnapshot,
} from "@sprocket/lang";
import { notify } from "../editor/shell/notifications.ts";
import { revealContributedPanel } from "../editor/shell/dock/dock.ts";
import { showQuickPick } from "../editor/shell/quickPick.ts";
import { store } from "../project/store.ts";
import { record } from "./activity.ts";
import { addLog } from "./logs.ts";
import { endpoints, grants, pointState } from "./hostState.ts";
import {
  parseClipboardMessage,
  readClipboard,
  writeClipboard,
  type ClipboardMessage,
} from "./clipboard.ts";
import { clearContext, setContext } from "./context.ts";
import { clearExtensionDialogs, showExtensionDialog } from "./dialogs.ts";
import { PANEL_ICONS } from "./icons.ts";
import { logMessage, watchingMessages } from "./messages.ts";
import {
  closeOwnedWorkspace,
  goToLink,
  openOwnedWorkspace,
  replaceOwnedProject,
  whileHandlingLink,
} from "./owned.ts";
import { clearPanelViews, setPanelView } from "./panels.ts";
import { contributionsTo, permissionInfo } from "./points.ts";
import { clearStatusItems, updateStatusItem } from "./statusItems.ts";
import { runTests } from "./testing.ts";
import { connectKept } from "./variables.ts";
import { readKept, writeKept } from "../editor/projects/storage.ts";
import { accountServer, authHeaders } from "../account/desktopAccount.ts";
import { fromFile, pickProjectFiles, ProjectFileError } from "../project/files.ts";
import { git, onGitEvent, repoSnapshot, sourceControlState } from "../project/git/session.ts";

const GIT_STEPS = new Set(["expectCommits", "expectBranch", "expectClean", "expectMerged"]);

// The studio's side of every extension, sandboxed or built in. Each one talks to it in the
// same messages; the host checks each against what the extension declared and was granted.

const MAX_BODY = 5_000_000;
const LINK_TIMEOUT = 10_000;

export const storageKey = (id: string, key: string) => `sprocket-ext:${id}:${key}`;

const warned = new Set<string>();

const lower = (text: string) => text[0]!.toLowerCase() + text.slice(1);

type HostMessage = SandboxMessage | ClipboardMessage;

const NEEDS: Record<HostMessage["type"], Permission | undefined> = {
  ...MESSAGE_PERMISSION,
  "clipboard-read": "clipboard",
  "clipboard-write": "clipboard",
};

const ATTEMPTS: Record<HostMessage["type"], string> = {
  result: "Sent a result",
  fire: "Started a script",
  "status-update": "Tried to change its status bar item",
  notify: "Tried to show a notification",
  "storage-get": "Tried to read saved data",
  "storage-set": "Tried to save data",
  "storage-remove": "Tried to delete saved data",
  fetch: "Tried to use the network",
  "panel-render": "Tried to update a panel",
  "panel-reveal": "Tried to open a panel",
  log: "Wrote to Logs",
  "context-set": "Set a context key",
  dialog: "Tried to show a dialog",
  "quick-pick": "Tried to show a list to pick from",
  "workspace-open": "Tried to open a project",
  "workspace-close": "Tried to close its project",
  "workspace-replace": "Tried to replace its project",
  "workspace-read": "Tried to read its project",
  "app-test": "Tried to test your app",
  "app-test-files": "Tried to test project files",
  "contributions-get": "Read contributions",
  "link-open": "Tried to open one of its links",
  "scm-state": "Tried to read Source Control",
  "scm-run": "Tried to use Source Control",
  "variables-read": "Tried to read variables",
  "variables-write": "Tried to change variables",
  "account-fetch": "Tried to use your Sprocket account",
  "clipboard-read": "Tried to read the clipboard",
  "clipboard-write": "Tried to change the clipboard",
};

export function blocked(manifest: ExtensionManifest, permission: Permission, action: string) {
  record(manifest.id, { action, permission, outcome: "blocked" });
  const key = `${manifest.id}:${permission}`;
  if (warned.has(key)) return;
  warned.add(key);
  notify({
    title: `${manifest.name} isn't allowed to ${lower(permissionInfo(permission).action)}`,
    detail: "It was stopped. You can allow it in the extension's Permissions.",
    kind: "warning",
    source: manifest.name,
  });
}

/** One extension's connection: messages in through `receive`, events out through `send`. */
export class Endpoint {
  private next = 0;
  private readonly pending = new Map<
    number,
    { resolve(v: unknown): void; reject(e: Error): void }
  >();
  private readonly fires = new Map<number, () => void>();
  private workspace: string | null | undefined;

  constructor(
    readonly manifest: ExtensionManifest,
    private readonly send: (message: object) => void,
  ) {}

  get id() {
    return this.manifest.id;
  }

  get adopted() {
    return endpoints.get(this.id) === this;
  }

  allows(permission: Permission) {
    return (
      this.adopted &&
      this.manifest.permissions.includes(permission) &&
      (grants.get(this.id) ?? []).includes(permission)
    );
  }

  /** Makes it the extension's live connection, replacing any older one. */
  adopt() {
    const old = endpoints.get(this.id);
    endpoints.set(this.id, this);
    if (old && old !== this) old.closed();
    this.post({ type: "grant", permissions: grants.get(this.id) ?? [] });
    this.syncWorkspace();
  }

  closed() {
    for (const call of this.pending.values()) call.reject(new Error("The extension stopped."));
    this.pending.clear();
  }

  post(message: { type: string; call?: number; [key: string]: unknown }) {
    if (watchingMessages()) logMessage(this, "studio", message);
    this.send(message);
  }

  /** Sends an event the extension answers with a `result`. */
  call(message: { type: string; [key: string]: unknown }, timeout?: number): Promise<unknown> {
    const call = this.next++;
    return new Promise((resolve, reject) => {
      this.pending.set(call, { resolve, reject });
      this.post({ ...message, call });
      if (timeout)
        setTimeout(() => {
          if (!this.pending.delete(call)) return;
          reject(new Error("The extension took too long to answer."));
        }, timeout);
    });
  }

  listen(message: { type: string; [key: string]: unknown }, fire: () => void): () => void {
    const listener = this.next++;
    this.fires.set(listener, fire);
    this.post({ ...message, listener });
    return () => {
      this.fires.delete(listener);
      this.post({ type: "unlisten", listener });
    };
  }

  syncWorkspace() {
    const owner = store.state.owner;
    const id = owner?.extension === this.id ? owner.id : null;
    if (id === this.workspace) return;
    this.workspace = id;
    this.post({ type: "workspace", workspace: id === null ? null : { id } });
  }

  receive(data: unknown) {
    const message = parseSandboxMessage(data) ?? parseClipboardMessage(data);
    const permission = message && NEEDS[message.type];
    const refused = !!permission && !this.allows(permission);
    if (watchingMessages()) logMessage(this, "extension", message, { refused });
    if (!message) {
      record(this.id, { action: "Sent a message the studio doesn't accept", outcome: "blocked" });
      return;
    }
    if (message.type === "result") {
      const call = this.pending.get(message.call);
      this.pending.delete(message.call);
      if (message.error !== undefined) call?.reject(new Error(message.error));
      else call?.resolve(message.value);
      return;
    }
    if (message.type === "fire") return this.fires.get(message.listener)?.();
    if (!this.adopted) return;
    if (permission && refused) {
      blocked(this.manifest, permission, ATTEMPTS[message.type]);
      if ("call" in message)
        this.reply(message.call, {
          error: `This extension isn't allowed to ${lower(permissionInfo(permission).action)}.`,
        });
      return;
    }
    void this.handle(message).catch((error: unknown) => {
      if ("call" in message)
        this.reply(message.call, { error: error instanceof Error ? error.message : String(error) });
    });
  }

  private reply(call: number, payload: { value?: unknown; error?: string }) {
    this.post({ type: "reply", call, ...payload });
  }

  private note(
    action: string,
    permission?: Permission,
    outcome: "allowed" | "info" = "allowed",
    options?: { quiet: boolean },
  ) {
    record(this.id, { action, ...(permission && { permission }), outcome }, options);
  }

  private async handle(message: HostMessage) {
    const { manifest } = this;
    switch (message.type) {
      case "status-update": {
        const item = manifest.contributes.statusBar?.find((i) => i.id === message.id);
        if (!item)
          return record(this.id, {
            action: `Tried to change status bar item “${message.id}”, which it didn't declare`,
            permission: "statusBar",
            outcome: "blocked",
          });
        updateStatusItem(this.id, message.id, message.update);
        return this.note("Updated its status bar item", "statusBar", "allowed", { quiet: true });
      }
      case "notify":
        notify({ ...message.notification, source: manifest.name });
        return this.note(`Showed a notification: “${message.notification.title}”`, "notifications");
      case "storage-get":
      case "storage-set":
      case "storage-remove":
        return this.answerStorage(message);
      case "fetch":
        return this.answerFetch(message);
      case "panel-render":
      case "panel-reveal": {
        const panel = manifest.contributes.panels?.find((p) => p.id === message.panel);
        if (!panel)
          return record(this.id, {
            action: `Tried to show panel “${message.panel}”, which it didn't declare`,
            permission: "panels",
            outcome: "blocked",
          });
        if (message.type === "panel-reveal") return revealContributedPanel(this.id, panel);
        setPanelView(this.id, panel.id, message.view);
        // Devtools tabs redraw several times a second, which would push everything else out.
        if (panel.location === "devtools") return;
        return this.note(`Updated panel “${panel.title}”`, "panels", "allowed", { quiet: true });
      }
      case "log":
        return addLog(this.id, message.text, message.level);
      case "context-set":
        return setContext(this.id, message.key, message.value);
      case "dialog": {
        this.note(`Showed a dialog: “${message.dialog.title}”`, "panels");
        const action = await showExtensionDialog(this.id, manifest.name, message.dialog);
        return this.reply(message.call, { value: action });
      }
      case "quick-pick": {
        const { pick } = message;
        const value = await new Promise<string | undefined>((resolve) =>
          showQuickPick({
            title: pick.title,
            placeholder: pick.placeholder,
            onDismiss: () => resolve(undefined),
            items: pick.items.map((item) => ({
              id: item.id,
              label: item.label,
              detail: item.detail,
              icon: item.icon && PANEL_ICONS[item.icon],
              run: () => resolve(item.id),
            })),
          }),
        );
        return this.reply(message.call, { value });
      }
      case "workspace-open":
        for (const problem of openOwnedWorkspace(this.id, message.options))
          this.note(problem, "workspaces", "info");
        this.note(`Opened its project “${message.options.title}”`, "workspaces");
        return this.reply(message.call, {});
      case "workspace-close":
        closeOwnedWorkspace(this.id);
        return this.reply(message.call, {});
      case "workspace-replace":
        if (!replaceOwnedProject(this.id, message.project, message.label))
          return this.reply(message.call, { error: "Its project isn't the one open." });
        this.note(`Replaced its project: ${message.label}`, "workspaces");
        return this.reply(message.call, {});
      case "workspace-read": {
        if (store.state.owner?.extension !== this.id)
          return this.reply(message.call, { error: "Its project isn't the one open." });
        const value: WorkspaceSnapshot = {
          project: structuredClone(store.state.project),
          ...(this.allows("sourceControl") && { repo: await repoSnapshot() }),
        };
        this.note("Read its project", "workspaces");
        return this.reply(message.call, { value });
      }
      case "scm-state":
        return this.reply(message.call, { value: await sourceControlState() });
      case "scm-run": {
        if (store.state.owner?.extension !== this.id)
          return this.reply(message.call, {
            error: "It can only change Source Control in a project it opened.",
          });
        const arg = message.arg ?? "";
        const value = await {
          commit: () => git.commit(arg),
          createBranch: () => git.createBranch(arg),
          checkout: () => git.checkout(arg),
          merge: () => git.merge(arg).then(() => undefined),
          stash: () => git.stash(),
          unstash: () => git.unstash(),
        }[message.action]();
        this.note(`Source Control: ${message.action}${arg ? ` ${arg}` : ""}`, "sourceControl");
        return this.reply(message.call, { value });
      }
      case "app-test": {
        const repo = message.tests.some((t) => t.steps.some((s) => GIT_STEPS.has(s.do)))
          ? await repoSnapshot()
          : undefined;
        const results = runTests(store.state.project, message.tests, repo);
        const passed = results.filter((r) => r.passed).length;
        this.note(`Tested your app: ${passed} of ${results.length} passed`, "testing");
        return this.reply(message.call, { value: results });
      }
      case "app-test-files": {
        const picked = await pickProjectFiles();
        const value: FileTestResult[] = picked.map(({ name, bytes }) => {
          try {
            return { file: name, results: runTests(fromFile(bytes, name).project, message.tests) };
          } catch (error) {
            if (!(error instanceof ProjectFileError)) throw error;
            return { file: name, results: [], error: error.message };
          }
        });
        if (value.length) this.note(`Tested ${value.length} picked files`, "testing");
        return this.reply(message.call, { value });
      }
      case "contributions-get": {
        if (!manifest.contributionPoints?.some((p) => p.id === message.point))
          return this.reply(message.call, {
            error: `It can only read points it defines, and it doesn't define ${message.point}.`,
          });
        return this.reply(message.call, { value: contributionsTo(message.point) });
      }
      case "link-open":
        return goToLink(this.id, message.path);
      case "variables-read":
      case "variables-write": {
        if (!this.keeps(message.kind))
          return this.reply(message.call, {
            error: `It can only keep variables of kinds it adds, and it doesn't add ${message.kind}.`,
          });
        if (message.type === "variables-write") {
          writeKept(message.values);
          return this.reply(message.call, {});
        }
        return this.reply(message.call, {
          value: { project: store.projectId(), values: readKept(message.kind) },
        });
      }
      case "account-fetch":
        return this.answerAccount(message);
      case "clipboard-read": {
        const value = await readClipboard();
        this.note("Read the clipboard", "clipboard");
        return this.reply(message.call, { value });
      }
      case "clipboard-write":
        await writeClipboard(message.text);
        this.note("Changed the clipboard", "clipboard");
        return this.reply(message.call, {});
    }
  }

  /** Whether it adds this kind of variable, and may keep them. */
  keeps(kind: string) {
    return (
      this.allows("variables") && !!this.manifest.contributes.variables?.some((v) => v.id === kind)
    );
  }

  private async answerAccount(message: Extract<SandboxMessage, { type: "account-fetch" }>) {
    const url = `${accountServer()}/api/x/${encodeURIComponent(this.id)}${message.path}`;
    let value: { status: number; body?: unknown };
    try {
      const response = await fetch(url, {
        method: message.method,
        credentials: "same-origin",
        headers: {
          ...(await authHeaders()),
          ...(message.body !== undefined && { "content-type": "application/json" }),
        },
        ...(message.body !== undefined && { body: message.body }),
      });
      const text = await response.text();
      let body: unknown;
      try {
        body = text ? JSON.parse(text) : undefined;
      } catch {
        body = undefined;
      }
      value = { status: response.status, ...(body !== undefined && { body }) };
    } catch {
      value = { status: 0 };
    }
    this.reply(message.call, { value });
  }

  private answerStorage(
    message: Extract<SandboxMessage, { type: "storage-get" | "storage-set" | "storage-remove" }>,
  ) {
    const key = storageKey(this.id, message.key);
    let value: unknown = null;
    try {
      if (message.type === "storage-get") value = JSON.parse(localStorage.getItem(key) ?? "null");
      else if (message.type === "storage-set") localStorage.setItem(key, message.value);
      else localStorage.removeItem(key);
    } catch {
      value = null;
    }
    const verb = { "storage-get": "Read", "storage-set": "Saved", "storage-remove": "Deleted" }[
      message.type
    ];
    this.note(`${verb} its saved data`, "storage");
    this.reply(message.call, { value });
  }

  private async answerFetch(message: Extract<SandboxMessage, { type: "fetch" }>) {
    const url = new URL(message.url);
    if (!hostAllowed(url, this.manifest.hosts)) {
      record(this.id, {
        action: `Tried to reach ${url.host}, which isn't one of its sites`,
        permission: "network",
        outcome: "blocked",
      });
      return this.reply(message.call, {
        error: `This extension can only reach ${this.manifest.hosts!.join(", ")}.`,
      });
    }
    if (url.origin === location.origin) {
      record(this.id, {
        action: "Tried to reach the studio itself",
        permission: "network",
        outcome: "blocked",
      });
      return this.reply(message.call, { error: "Extensions can't reach the studio itself." });
    }
    this.note(
      `${message.method === "POST" ? "Sent data to" : "Downloaded from"} ${url.host}`,
      "network",
    );
    try {
      const response = await fetch(url, {
        method: message.method,
        body: message.body,
        headers: message.contentType ? { "content-type": message.contentType } : undefined,
        credentials: "omit",
        referrerPolicy: "no-referrer",
        cache: "no-store",
      });
      const body = await response.text();
      if (body.length > MAX_BODY) throw new Error("The response was too big.");
      this.reply(message.call, {
        value: {
          status: response.status,
          statusText: response.statusText,
          contentType: response.headers.get("content-type") ?? "",
          body,
        },
      });
    } catch (error) {
      this.reply(message.call, {
        error: error instanceof Error ? error.message : "The request failed.",
      });
    }
  }
}

export const endpointOf = (id: string) => endpoints.get(id);

const RUN_WAIT = 2000;

connectKept(
  (kind, keys) => {
    for (const endpoint of endpoints.values())
      if (endpoint.keeps(kind)) endpoint.post({ type: "variables", kind, keys });
  },
  async (kinds) => {
    const keepers = [...endpoints.values()].filter((e) => [...kinds].some((k) => e.keeps(k)));
    await Promise.allSettled(keepers.map((e) => e.call({ type: "will-run" }, RUN_WAIT)));
  },
);

/** What an extension may do now. The host decides with this; the extension only gets a copy. */
export function setGrants(id: string, permissions: readonly Permission[]) {
  grants.set(id, permissions);
  endpoints.get(id)?.post({ type: "grant", permissions });
}

export function disconnect(id: string) {
  const endpoint = endpoints.get(id);
  endpoints.delete(id);
  endpoint?.closed();
  clearStatusItems(id);
  clearPanelViews(id);
  clearContext(id);
  clearExtensionDialogs(id);
}

export function runExtensionCommand(id: string, command: string) {
  const endpoint = endpoints.get(id);
  const declared = endpoint?.manifest.contributes.commands?.find((c) => c.id === command);
  if (!endpoint || !declared) return;
  if (!endpoint.allows("commands"))
    return blocked(endpoint.manifest, "commands", `Tried to run command “${declared.title}”`);
  record(id, {
    action: `Ran command “${declared.title}”`,
    permission: "commands",
    outcome: "allowed",
  });
  endpoint.post({ type: "command", id: command });
}

/** A Sprocket Devtools button an extension added: runs its command handler, in development only. */
export function runDevtoolsItem(id: string, item: string) {
  const endpoint = endpoints.get(id);
  const declared = endpoint?.manifest.contributes.devtools?.find((d) => d.id === item);
  if (!import.meta.env.DEV || !endpoint || !declared || !endpoint.allows("commands")) return;
  record(id, {
    action: `Ran devtools “${declared.title}”`,
    permission: "commands",
    outcome: "allowed",
  });
  endpoint.post({ type: "command", id: item });
}

export function sendPanelEvent(
  id: string,
  panel: string,
  event: { kind: "open" } | { kind: "close" } | { kind: "action"; action: string; label: string },
) {
  const endpoint = endpoints.get(id);
  const declared = endpoint?.manifest.contributes.panels?.find((p) => p.id === panel);
  if (!endpoint || !declared || !endpoint.allows("panels")) return;
  if (event.kind === "open") {
    record(
      id,
      { action: `Opened panel “${declared.title}”`, permission: "panels", outcome: "info" },
      { quiet: true },
    );
    endpoint.post({ type: "panel-open", panel });
  } else if (event.kind === "close") {
    endpoint.post({ type: "panel-close", panel });
  } else {
    record(
      id,
      {
        action: `You pressed “${event.label}” in “${declared.title}”`,
        permission: "panels",
        outcome: "info",
      },
      { quiet: true },
    );
    endpoint.post({ type: "panel-action", panel, action: event.action });
  }
}

/** Opens one of an extension's links; true when it opened a workspace for it. */
export async function openLink(id: string, path: string): Promise<boolean> {
  const endpoint = endpoints.get(id);
  if (!endpoint) return false;
  record(id, { action: `Opened its link “${path || "/"}”`, outcome: "info" });
  return whileHandlingLink(id, path, async () => {
    await endpoint.call({ type: "link", path }, LINK_TIMEOUT);
  }).catch(() => false);
}

/** Tells each extension when what's added to the points it defines changes. */
export function syncContributions() {
  const next = new Map<string, string>();
  for (const endpoint of endpoints.values())
    for (const point of endpoint.manifest.contributionPoints ?? []) {
      const key = `${endpoint.id}\u0000${point.id}`;
      const value = JSON.stringify(contributionsTo(point.id));
      next.set(key, value);
      if (pointState.get(key) !== value && pointState.has(key))
        endpoint.post({ type: "contributions", point: point.id });
    }
  pointState.clear();
  for (const [key, value] of next) pointState.set(key, value);
}

if (typeof window !== "undefined") {
  let workspace = store.state.workspace;
  let owner = store.state.owner;
  const stopWorkspace = store.subscribe(() => {
    if (store.state.workspace === workspace && store.state.owner === owner) return;
    workspace = store.state.workspace;
    owner = store.state.owner;
    for (const endpoint of endpoints.values()) endpoint.syncWorkspace();
  });
  const stopGit = onGitEvent((event) => {
    for (const endpoint of endpoints.values())
      if (endpoint.allows("sourceControl")) endpoint.post({ type: "scm", event });
  });
  const stopEdit = store.onEdit(() => {
    const extension = store.state.owner?.extension;
    if (extension) endpoints.get(extension)?.post({ type: "edit" });
  });
  // The store outlives a hot reload, so a reloaded module would listen twice.
  import.meta.hot?.dispose(() => {
    stopWorkspace();
    stopGit();
    stopEdit();
  });
}
