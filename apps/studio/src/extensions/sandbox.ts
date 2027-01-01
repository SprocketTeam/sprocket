import {
  PERMISSIONS,
  validateManifest,
  type BlockBehavior,
  type ContributionPoint,
  type Extension,
  type ExtensionManifest,
  type FieldValues,
  type RunContext,
  type Value,
} from "@sprocket/lang";
import { record } from "./activity.ts";
import { createClient } from "./client.ts";
import { disconnect, Endpoint, endpointOf, storageKey } from "./host.ts";
import { isRecord } from "../isRecord.ts";

// Runs before the extension's code, in its worker. The `Sprocket` object is the same client
// built-ins get; its state lives in a closure the extension can't reach. Its checks only make
// errors clear: the host checks every message again.
const PRELUDE = `(() => {
"use strict";
const post = self.postMessage.bind(self);
const lock = (name, value) => {
  try { Object.defineProperty(self, name, { value, writable: false, configurable: false }); } catch {}
};
// The worker runs in an opaque origin with no network (see FRAME); these only make errors clear.
for (const name of ["XMLHttpRequest", "WebSocket", "WebTransport", "EventSource", "importScripts", "Worker", "SharedWorker", "BroadcastChannel", "indexedDB", "caches", "Notification", "FileReaderSync"]) lock(name, undefined);
lock("navigator", Object.freeze({ userAgent: navigator.userAgent, language: navigator.language, languages: Object.freeze([...navigator.languages]), onLine: navigator.onLine }));
const client = (${createClient.toString()})(post);
const NULL_BODY = [101, 103, 204, 205, 304];
lock("fetch", async (input, init = {}) => {
  client.need("network", "use the network");
  const headers = new Headers(init.headers ?? {});
  const reply = await client.ask("fetch", {
    url: String(input && input.url ? input.url : input),
    method: String(init.method ?? "GET").toUpperCase(),
    body: init.body == null ? undefined : String(init.body),
    contentType: headers.get("content-type") ?? undefined,
  });
  return new Response(NULL_BODY.includes(reply.status) ? null : reply.body, {
    status: reply.status,
    statusText: reply.statusText,
    headers: reply.contentType ? { "content-type": reply.contentType } : {},
  });
});
lock("Sprocket", client.api);
self.addEventListener("message", (event) => {
  // Only the studio's own messages: the extension could dispatch fake ones.
  if (event.isTrusted) client.receive(event.data);
});
setTimeout(() => {
  const definition = client.definition();
  if (!definition) throw new Error("The extension didn't call Sprocket.register().");
  const { behaviors = {}, ...manifest } = definition;
  post({
    type: "registered",
    manifest: JSON.parse(JSON.stringify(manifest)),
    behaviors: Object.fromEntries(
      Object.entries(behaviors).map(([opcode, b]) => [opcode, { run: typeof b.run === "function", listen: typeof b.listen === "function" }]),
    ),
  });
});
})();
`;

export interface SandboxHandle {
  extension: Extension;
  /** Runs in the studio page itself, imported from a file with "Run without sandbox". */
  unsandboxed: boolean;
  adopt(): void;
  stop(): void;
}

/** What `loadSandboxed` needs from a worker, so the iframe relay and in-page runs look like one. */
interface Runner {
  postMessage(message: unknown): void;
  terminate(): void;
  onmessage: ((event: { data: unknown }) => void) | null;
  onerror: ((event: { message: string; preventDefault(): void }) => void) | null;
}

// An opaque origin (no studio storage, cookies or pages) whose CSP has no network, so neither
// does the worker it starts: no fetch, import(), FontFace or eval. The studio relays fetch itself.
const CSP = "default-src 'none'; script-src 'unsafe-inline' blob:; worker-src blob:";
const FRAME = `<!doctype html><meta http-equiv="Content-Security-Policy" content="${CSP}"><script>
onmessage = (event) => {
  const port = event.ports[0];
  if (event.source !== parent || !port) return;
  onmessage = null;
  const fail = (message) => port.postMessage({ kind: "error", message });
  let worker;
  try {
    const url = URL.createObjectURL(new Blob([event.data], { type: "text/javascript" }));
    worker = new Worker(url, { name: "sprocket-extension" });
  } catch {
    return fail("This browser can't start the extension sandbox.");
  }
  worker.onmessage = (m) => port.postMessage({ kind: "message", data: m.data });
  worker.onerror = (e) => {
    e.preventDefault();
    fail(e.message || "The extension sandbox couldn't start it.");
  };
  port.onmessage = (m) => worker.postMessage(m.data);
};
</script>`;

function framed(source: string): Runner {
  const frame = document.createElement("iframe");
  frame.setAttribute("sandbox", "allow-scripts");
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  frame.style.display = "none";
  frame.srcdoc = FRAME;
  const { port1, port2 } = new MessageChannel();
  const runner: Runner = {
    postMessage: (message) => port1.postMessage(message),
    terminate: () => {
      port1.close();
      frame.remove();
    },
    onmessage: null,
    onerror: null,
  };
  // Only this port: nothing else on the page can speak for the extension.
  port1.onmessage = ({ data }) => {
    if (!isRecord(data)) return;
    if (data.kind === "message") runner.onmessage?.({ data: data.data });
    else if (data.kind === "error")
      runner.onerror?.({
        message: typeof data.message === "string" ? data.message : "",
        preventDefault() {},
      });
  };
  frame.addEventListener("load", () => frame.contentWindow?.postMessage(source, "*", [port2]), {
    once: true,
  });
  document.body.append(frame);
  return runner;
}

/** Runs the code in the studio page, with the same client and messages as a sandboxed one. */
function inPage(source: string): Runner {
  // It can reach everything on the page, so the development agent bridge goes, and stays gone.
  if (import.meta.env.DEV)
    Object.defineProperty(globalThis, "__SPROCKET_AGENT__", {
      value: undefined,
      writable: false,
      configurable: false,
    });
  let stopped = false;
  const runner: Runner = {
    postMessage: (message) =>
      queueMicrotask(() => !stopped && client.receive(structuredClone(message))),
    terminate: () => {
      stopped = true;
    },
    onmessage: null,
    onerror: null,
  };
  const post = (message: object) =>
    queueMicrotask(() => !stopped && runner.onmessage?.({ data: structuredClone(message) }));
  const client = createClient(post);
  setTimeout(() => {
    const fail = (message: string) => runner.onerror?.({ message, preventDefault() {} });
    try {
      // oxlint-disable-next-line typescript/no-implied-eval -- running it unsandboxed is the point
      new Function("Sprocket", source)(client.api);
    } catch (error) {
      return fail(error instanceof Error ? error.message : String(error));
    }
    const definition = client.definition();
    if (!definition) return fail("The extension didn't call Sprocket.register().");
    const { behaviors = {}, ...manifest } = definition;
    post({
      type: "registered",
      manifest: JSON.parse(JSON.stringify(manifest)),
      behaviors: Object.fromEntries(
        Object.entries(behaviors).map(([opcode, b]) => [
          opcode,
          { run: typeof b.run === "function", listen: typeof b.listen === "function" },
        ]),
      ),
    });
  });
  return runner;
}

const workers = new Map<string, Runner>();

const lower = (text: string) => text[0]!.toLowerCase() + text.slice(1);

function parseBehaviors(input: unknown, manifest: ExtensionManifest) {
  const out: Record<string, { run: boolean; listen: boolean }> = {};
  if (!isRecord(input)) return out;
  for (const block of manifest.contributes.blocks ?? []) {
    const has = input[block.opcode];
    if (!isRecord(has)) continue;
    const { run, listen } = has;
    out[block.opcode] = { run: run === true, listen: listen === true };
  }
  return out;
}

export function loadSandboxed(
  source: string,
  points: readonly ContributionPoint[] = [],
  { unsandboxed = false } = {},
): Promise<SandboxHandle> {
  const worker = unsandboxed ? inPage(source) : framed(`${PRELUDE}\n${source}`);
  return new Promise((resolve, reject) => {
    const fail = (message: string) => {
      clearTimeout(timer);
      worker.terminate();
      reject(new Error(message));
    };
    const timer = setTimeout(() => fail("The extension didn't register within 5 seconds."), 5000);
    worker.onerror = (event) => {
      event.preventDefault();
      fail(event.message || "The extension failed to load.");
    };
    worker.onmessage = ({ data }) => {
      if (!isRecord(data) || data.type !== "registered") return;
      clearTimeout(timer);
      const checked = validateManifest(data.manifest, { points });
      if (!checked.ok) return fail(checked.error);
      const manifest = checked.value;
      const endpoint = new Endpoint(manifest, (message) => worker.postMessage(message));
      worker.onmessage = ({ data }) => endpoint.receive(data);
      const extension = connect(endpoint, parseBehaviors(data.behaviors, manifest));
      worker.onerror = (event) => {
        event.preventDefault();
        record(manifest.id, { action: `Had an error: ${event.message}`, outcome: "info" });
      };
      resolve({
        extension,
        unsandboxed,
        adopt: () => {
          const old = workers.get(manifest.id);
          if (old && old !== worker) old.terminate();
          workers.set(manifest.id, worker);
          endpoint.adopt();
        },
        stop: () => (endpoint.adopted ? stopSandbox(manifest.id) : worker.terminate()),
      });
    };
  });
}

function connect(
  endpoint: Endpoint,
  available: Record<string, { run: boolean; listen: boolean }>,
): Extension {
  const { manifest } = endpoint;
  let next = 0;
  const stateIds = new WeakMap<object, number>();
  const denied = () =>
    new Error(
      `${manifest.name} isn't allowed to ${lower(PERMISSIONS.blocks)}. Allow it in Extensions.`,
    );
  const behaviors: Record<string, BlockBehavior> = {};
  for (const [opcode, has] of Object.entries(available)) {
    behaviors[opcode] = {
      ...(has.run && {
        run: ({ fields, args, time, state }: RunContext) => {
          if (!endpoint.allows("blocks")) throw denied();
          record(
            manifest.id,
            { action: `Ran “${opcode}”`, permission: "blocks", outcome: "allowed" },
            { quiet: true },
          );
          if (!stateIds.has(state)) stateIds.set(state, next++);
          return endpoint.call({
            type: "run",
            opcode,
            state: stateIds.get(state),
            context: { fields, args, time },
          }) as Promise<Value>;
        },
      }),
      ...(has.listen && {
        listen: (fields: FieldValues, fire: () => void) => {
          if (!endpoint.allows("blocks")) return () => {};
          record(
            manifest.id,
            { action: `Started “${opcode}”`, permission: "blocks", outcome: "allowed" },
            { quiet: true },
          );
          return endpoint.listen({ type: "listen", opcode, fields }, fire);
        },
      }),
    } as BlockBehavior;
  }
  return {
    ...manifest,
    module: manifest.module ?? "",
    blocks: manifest.contributes.blocks ?? [],
    behaviors,
    builtIn: false,
  };
}

export const isSandboxRunning = (id: string) => workers.has(id);

export function stopSandbox(id: string) {
  if (endpointOf(id)?.adopted && workers.has(id)) disconnect(id);
  workers.get(id)?.terminate();
  workers.delete(id);
}

export function forgetStorage(id: string) {
  const prefix = storageKey(id, "");
  for (const key of Object.keys(localStorage))
    if (key.startsWith(prefix)) localStorage.removeItem(key);
}
