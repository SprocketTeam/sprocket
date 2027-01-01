import type {
  AccountReply,
  AppTest,
  ExtensionApi,
  ExtensionDefinition,
  FileTestResult,
  PointContribution,
  SourceControlEvent,
  SourceControlState,
  TestResult,
  WorkspaceSnapshot,
} from "@sprocket/lang";

export interface Client {
  api: ExtensionApi;
  receive(data: unknown): void;
  ask(type: string, payload: object): Promise<unknown>;
  need(permission: string, what: string): void;
  definition(): ExtensionDefinition | null;
}

/**
 * The extension's side of the `Sprocket` object. Sandboxed extensions get it as source text
 * in their worker; built-ins get it in the studio. Both talk to the host in messages only, so
 * it must stay self-contained: it can't use anything from outside this function.
 */
export function createClient(post: (message: object) => void): Client {
  const granted = new Set<string>();
  let asked = 0;
  const replies = new Map<number, { resolve(v: unknown): void; reject(e: Error): void }>();
  const ask = <T = unknown>(type: string, payload: object) => {
    const call = asked++;
    post({ type, call, ...payload });
    return new Promise<T>((resolve, reject) =>
      replies.set(call, { resolve: (value) => resolve(value as T), reject }),
    );
  };
  const need = (permission: string, what: string) => {
    if (!granted.has(permission))
      throw new Error(
        `This extension isn't allowed to ${what}. Allow ${permission} in its Permissions.`,
      );
  };
  const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value ?? null)) as T;
  const log = (text: unknown, level: unknown = "info") =>
    post({ type: "log", text: String(text), level: String(level) });
  const failed = (e: unknown) => {
    console.error(e);
    log((e as Error)?.message ?? e, "error");
  };
  const safely = (fn: unknown, ...args: unknown[]) => {
    try {
      const result = typeof fn === "function" ? fn(...args) : undefined;
      if (result && typeof result.catch === "function") result.catch(failed);
      return result;
    } catch (e) {
      failed(e);
    }
  };

  let definition: ExtensionDefinition | null = null;
  const commands = new Map<string, () => unknown>();
  const panelOpen = new Map<string, () => unknown>();
  const panelClose = new Map<string, () => unknown>();
  const panelActions = new Map<string, (action: string) => unknown>();
  const workspaceHandlers: ((w: { id: string } | null) => void)[] = [];
  const editHandlers: (() => void)[] = [];
  const scmHandlers: ((event: SourceControlEvent) => void)[] = [];
  const linkHandlers: ((path: string) => unknown)[] = [];
  const pointHandlers = new Map<string, (() => void)[]>();
  const variableHandlers = new Map<string, ((keys: string[]) => void)[]>();
  const runHandlers: (() => unknown)[] = [];
  let workspace: { id: string } | null = null;
  const states = new Map<number, Record<string, unknown>>();
  const listeners = new Map<number, () => void>();

  const scmRun = async <T>(action: string, arg?: string) => {
    need("sourceControl", "use Source Control");
    return await ask<T>("scm-run", { action, ...(arg !== undefined && { arg: String(arg) }) });
  };

  const api: ExtensionApi = Object.freeze({
    register(extension: ExtensionDefinition) {
      if (definition) throw new Error("Sprocket.register() can only be called once.");
      definition = extension;
    },
    storage: Object.freeze({
      get: async (key: string) => (
        need("storage", "save data"),
        ask("storage-get", { key: String(key) })
      ),
      set: async (key: string, value: unknown) => {
        need("storage", "save data");
        await ask("storage-set", { key: String(key), value: JSON.stringify(value ?? null) });
      },
      remove: async (key: string) => {
        need("storage", "save data");
        await ask("storage-remove", { key: String(key) });
      },
    }),
    clipboard: Object.freeze({
      readText: async () => {
        need("clipboard", "read the clipboard");
        return ask<string>("clipboard-read", {});
      },
      writeText: async (text: string) => {
        need("clipboard", "change the clipboard");
        await ask("clipboard-write", { text: String(text) });
      },
    }),
    variables: Object.freeze({
      read: async (kind: string) => {
        need("variables", "keep variables");
        return ask<{ project: string; values: Record<string, string> }>("variables-read", {
          kind: String(kind),
        });
      },
      write: async (kind: string, values: Record<string, string | null>) => {
        need("variables", "keep variables");
        await ask("variables-write", { kind: String(kind), values: clone(values) });
      },
      onDidChange: (kind: string, handler: (keys: string[]) => void) => {
        const key = String(kind);
        variableHandlers.set(key, [...(variableHandlers.get(key) ?? []), handler]);
      },
      onWillRun: (handler: () => unknown) => void runHandlers.push(handler),
    }),
    account: Object.freeze({
      fetch: async (path: string, init: { method?: "GET" | "POST"; body?: unknown } = {}) => {
        need("account", "use your Sprocket account");
        return ask<AccountReply>("account-fetch", {
          path: String(path),
          method: init.method === "POST" ? "POST" : "GET",
          ...(init.body !== undefined && { body: JSON.stringify(init.body) }),
        });
      },
    }),
    statusBar: Object.freeze({
      update: (id: string, update: object) =>
        post({ type: "status-update", id: String(id), update: { ...update } }),
    }),
    notify: async (notification: object) => {
      need("notifications", "show notifications");
      post({ type: "notify", notification: { ...notification } });
    },
    commands: Object.freeze({
      register: (id: string, handler: () => unknown) => void commands.set(String(id), handler),
    }),
    panels: Object.freeze({
      render: (id: string, view: unknown) =>
        post({ type: "panel-render", panel: String(id), view: clone(view ?? []) }),
      reveal: (id: string) => post({ type: "panel-reveal", panel: String(id) }),
      onOpen: (id: string, handler: () => unknown) => void panelOpen.set(String(id), handler),
      onClose: (id: string, handler: () => unknown) => void panelClose.set(String(id), handler),
      onAction: (id: string, handler: (action: string) => unknown) =>
        void panelActions.set(String(id), handler),
    }),
    log: (text: string, level?: string) => log(text, level),
    context: Object.freeze({
      set: (key: string, value: unknown) =>
        post({ type: "context-set", key: String(key), value: value ?? null }),
    }),
    window: Object.freeze({
      showDialog: async (dialog: object) => {
        need("panels", "show dialogs");
        return (await ask("dialog", { dialog: clone(dialog) })) as string | undefined;
      },
      showQuickPick: async (pick: object) => {
        need("commands", "show a list to pick from");
        return (await ask("quick-pick", { pick: clone(pick) })) as string | undefined;
      },
    }),
    workspace: Object.freeze({
      open: async (options: object) => {
        need("workspaces", "open projects");
        await ask("workspace-open", { options: clone(options) });
      },
      close: async () => {
        need("workspaces", "open projects");
        await ask("workspace-close", {});
      },
      replace: async (project: unknown, label: string) => {
        need("workspaces", "open projects");
        await ask("workspace-replace", { project: clone(project), label: String(label) });
      },
      read: async () => {
        need("workspaces", "open projects");
        return (await ask("workspace-read", {})) as WorkspaceSnapshot;
      },
      onDidChange: (handler: (w: { id: string } | null) => void) => {
        workspaceHandlers.push(handler);
        // Read it when it fires: a workspace message queued earlier may have changed it.
        queueMicrotask(() => safely(handler, workspace));
      },
      onDidEdit: (handler: () => void) => void editHandlers.push(handler),
    }),
    sourceControl: Object.freeze({
      state: async () => {
        need("sourceControl", "use Source Control");
        return ask<SourceControlState>("scm-state", {});
      },
      commit: (message: string) => scmRun<string>("commit", message),
      createBranch: (name: string) => scmRun<void>("createBranch", name),
      checkout: (ref: string) => scmRun<void>("checkout", ref),
      merge: (branch: string) => scmRun<void>("merge", branch),
      stash: () => scmRun<void>("stash"),
      unstash: () => scmRun<void>("unstash"),
      onDidChange: (handler: (event: SourceControlEvent) => void) => void scmHandlers.push(handler),
    }),
    app: Object.freeze({
      test: async (tests: AppTest[]) => {
        need("testing", "test your app");
        return ask<TestResult[]>("app-test", { tests: clone(tests) });
      },
      testFiles: async (tests: AppTest[]) => {
        need("testing", "test your app");
        return ask<FileTestResult[]>("app-test-files", { tests: clone(tests) });
      },
    }),
    contributions: Object.freeze({
      get: (point: string) =>
        ask<PointContribution[]>("contributions-get", { point: String(point) }),
      onDidChange: (point: string, handler: () => void) => {
        const key = String(point);
        pointHandlers.set(key, [...(pointHandlers.get(key) ?? []), handler]);
      },
    }),
    links: Object.freeze({
      onOpen: (handler: (path: string) => unknown) => void linkHandlers.push(handler),
      open: (path: string) => {
        need("workspaces", "open projects");
        post({ type: "link-open", path: String(path) });
      },
    }),
  });

  async function receive(data: unknown) {
    const message = data as Record<string, any>;
    switch (message.type) {
      case "reply": {
        const pending = replies.get(message.call);
        replies.delete(message.call);
        if (!pending) return;
        if (message.error) pending.reject(new Error(message.error));
        else pending.resolve(message.value);
        return;
      }
      case "grant":
        granted.clear();
        for (const permission of message.permissions) granted.add(permission);
        return;
      case "run": {
        const state = states.get(message.state) ?? {};
        states.set(message.state, state);
        try {
          const behavior = definition?.behaviors?.[message.opcode];
          const value = await behavior!.run!({ ...message.context, state });
          post({ type: "result", call: message.call, value });
        } catch (error) {
          post({
            type: "result",
            call: message.call,
            error: String((error as Error)?.message ?? error),
          });
        }
        return;
      }
      case "listen": {
        const behavior = definition?.behaviors?.[message.opcode];
        const stop = behavior?.listen?.(message.fields, () =>
          post({ type: "fire", listener: message.listener }),
        );
        if (stop) listeners.set(message.listener, stop);
        return;
      }
      case "unlisten":
        safely(listeners.get(message.listener));
        listeners.delete(message.listener);
        return;
      case "command":
        safely(commands.get(message.id));
        return;
      case "panel-open":
        safely(panelOpen.get(message.panel));
        return;
      case "panel-close":
        safely(panelClose.get(message.panel));
        return;
      case "panel-action":
        safely(panelActions.get(message.panel), message.action);
        return;
      case "workspace":
        workspace = message.workspace ?? null;
        for (const handler of workspaceHandlers) safely(handler, workspace);
        return;
      case "edit":
        for (const handler of editHandlers) safely(handler);
        return;
      case "scm":
        for (const handler of scmHandlers) safely(handler, message.event);
        return;
      case "contributions":
        for (const handler of pointHandlers.get(message.point) ?? []) safely(handler);
        return;
      case "variables":
        for (const handler of variableHandlers.get(message.kind) ?? [])
          safely(handler, [...message.keys]);
        return;
      case "will-run":
        await Promise.allSettled(runHandlers.map(async (handler) => safely(handler)));
        post({ type: "result", call: message.call });
        return;
      case "link": {
        try {
          for (const handler of linkHandlers) await handler(message.path);
          post({ type: "result", call: message.call });
        } catch (error) {
          post({
            type: "result",
            call: message.call,
            error: String((error as Error)?.message ?? error),
          });
        }
        return;
      }
    }
  }

  return { api, receive: (data) => void receive(data), ask, need, definition: () => definition };
}
