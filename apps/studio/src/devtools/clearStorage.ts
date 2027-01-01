import { allowLeaving } from "../editor/projects/leave.ts";
import { stop } from "../editor/scene/runner.ts";

/** Clears everything this site saved, then opens the home page. */
export async function freshStart() {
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
  allowLeaving();
  stop();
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
