import { getUpdates, setUpdatesPaused, subscribeUpdates } from "./updates.ts";
import { wipeLocal } from "./wipeLocal.ts";

// Plain DOM, so it needs nothing from the site or the docs.
const CSS = `
.spd { height: 100%; display: flex; flex-direction: column; gap: 12px; padding: 12px; overflow: auto; box-sizing: border-box; background: #111; color: #eee; font: 12px/1.5 system-ui, sans-serif; }
.spd div { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
.spd button { font: inherit; color: inherit; background: #222; border: 1px solid #3a3a3a; border-radius: 6px; padding: 2px 8px; cursor: pointer; }
.spd button:hover { background: #2c2c2c; }
.spd details { border: 1px solid #2c2c2c; border-radius: 6px; padding: 4px 8px; }
.spd summary { cursor: pointer; font-family: ui-monospace, monospace; }
.spd .spd-warn { margin: 0; color: #f87171; font-weight: 600; }
.spd pre { margin: 6px 0; max-height: 240px; overflow: auto; white-space: pre-wrap; word-break: break-all; }
`;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text?: string,
  ...children: Node[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  for (const child of children) node.appendChild(child);
  return node;
}

function button(label: string, onClick: () => void) {
  const node = el("button", label);
  node.type = "button";
  node.addEventListener("click", onClick);
  return node;
}

function pretty(raw: string) {
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

/** Clears everything this site saved, then opens the home page. */
async function freshStart() {
  const clear = () => {
    localStorage.clear();
    sessionStorage.clear();
    for (const cookie of document.cookie.split("; ")) {
      const name = cookie.split("=")[0];
      if (name) document.cookie = `${name}=; path=/; max-age=0`;
    }
  };
  // Saves that flush on pagehide run first and would write the old state back.
  window.addEventListener("pagehide", clear);
  clear();
  const databases = (await indexedDB.databases?.()) ?? [];
  await Promise.all(
    databases.flatMap(({ name }) =>
      name
        ? new Promise((resolve) => {
            const request = indexedDB.deleteDatabase(name);
            request.onsuccess = request.onerror = request.onblocked = resolve;
          })
        : [],
    ),
  );
  if ("caches" in window) for (const key of await caches.keys()) await caches.delete(key);
  location.replace("/");
}

/** Draws the panel into `target` and returns the function that removes it. */
export function mountPanel(target: HTMLElement) {
  const pause = button("", () => setUpdatesPaused(!getUpdates().paused));
  const showPaused = () => {
    const { paused, changed } = getUpdates();
    pause.textContent = paused ? `Resume updates (${changed.length} changed)` : "Pause updates";
  };

  const storage = el("div");
  storage.style.cssText = "flex-direction: column; align-items: stretch;";
  const showStorage = () => {
    const keys = Object.keys(localStorage).sort();
    storage.replaceChildren(
      el("div", undefined, el("strong", "localStorage"), button("Refresh", showStorage)),
      ...(keys.length
        ? keys.map((key) =>
            el(
              "details",
              undefined,
              el("summary", key),
              el("pre", pretty(localStorage.getItem(key) ?? "")),
              button("Delete", () => {
                localStorage.removeItem(key);
                showStorage();
              }),
            ),
          )
        : [el("span", "No keys")]),
    );
  };

  const fresh = el("div");
  const warning = el(
    "p",
    `Fresh Start deletes everything saved locally for ${location.host}, including keys from other projects on this port. Cloud data is kept. This can't be undone.`,
  );
  warning.className = "spd-warn";
  const ask = () =>
    fresh.replaceChildren(
      button("Fresh Start…", () =>
        fresh.replaceChildren(
          el("span", "Delete local storage, IndexedDB, caches, and readable cookies?"),
          button("Delete All Local Data", () => void freshStart()),
          button("Cancel", ask),
        ),
      ),
    );

  const wipe = el("div");
  const askWipe = (problem = "") =>
    wipe.replaceChildren(
      button("Wipe Local Database (Miniflare)", () =>
        wipe.replaceChildren(
          button(`Delete Everything at ${location.host}`, () => {
            wipe.replaceChildren(el("span", "Deleting…"));
            void wipeLocal("database").then((failed) =>
              failed ? askWipe(failed) : location.reload(),
            );
          }),
          button("Cancel", () => askWipe()),
        ),
      ),
      el("span", problem || "Only on this computer. Production isn't changed."),
    );

  const root = el(
    "section",
    undefined,
    el("style", CSS),
    el(
      "div",
      undefined,
      button("Reload", () => location.reload()),
      button("Phone window", () =>
        window.open(location.href, "sprocket-phone", "popup,width=390,height=844"),
      ),
      pause,
    ),
    warning,
    fresh,
    wipe,
    storage,
  );
  root.className = "spd";

  ask();
  askWipe();
  showPaused();
  showStorage();
  const unsubscribe = subscribeUpdates(showPaused);
  target.replaceChildren(root);
  return () => {
    unsubscribe();
    root.remove();
  };
}
