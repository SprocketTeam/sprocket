import type { Plugin } from "vite-plus";

const CLIENT = /vite\/client\/client\.mjs/;
const RERUN = "if (!hmrClient.dataMap.has(ownerPath)) hmrClient.dataMap.set(ownerPath, {});";
const ACCEPTED = "if (disposer) await disposer(this.dataMap.get(acceptedPath));";
const REGISTER = "this.hmrClient.disposeMap.set(this.ownerPath, cb);";

/** Vite's client, disposing every module that runs again; undefined when it isn't the code we know. */
export function patchClient(code: string): string | undefined {
  if (![RERUN, ACCEPTED, REGISTER].every((part) => code.includes(part))) return undefined;
  return code
    .replace(
      RERUN,
      `${RERUN}
    const rerun = hmrClient.disposeMap.get(ownerPath);
    hmrClient.disposeMap.delete(ownerPath);
    rerun?.(hmrClient.dataMap.get(ownerPath));`,
    )
    .replace(ACCEPTED, `this.disposeMap.delete(acceptedPath);\n${ACCEPTED}`)
    .replace(
      REGISTER,
      `const before = this.hmrClient.disposeMap.get(this.ownerPath);
    this.hmrClient.disposeMap.set(this.ownerPath, before ? (data) => (before(data), cb(data)) : cb);`,
    );
}

/**
 * Vite calls `hot.dispose` only for the module that accepts an update. The modules between it and
 * the edited file run again without it, so what they subscribed to leaks and what they save in
 * `hot.data` is lost. This runs a module's disposers just before it runs again, and all of them:
 * Vite keeps only a module's last.
 */
export function disposeReruns(): Plugin {
  return {
    name: "sprocket-dispose-reruns",
    apply: "serve",
    transform: {
      filter: { id: CLIENT },
      handler(code) {
        const patched = patchClient(code);
        if (patched) return { code: patched, map: null };
        this.warn("Vite's client changed, so modules that run again aren't disposed.");
      },
    },
  };
}
