import { isDesktop } from "./platform.ts";

const SCHEME = "sprocket:";

/** From the web studio: opens this page in the desktop app (sprocket://open/lesson/...). */
export function openInDesktopApp() {
  location.href = `${SCHEME}//open${location.pathname}${location.search}`;
}

function pathOf(url: string): string | null {
  try {
    const parsed = new URL(url);
    return parsed.protocol === SCHEME ? `${parsed.pathname || "/"}${parsed.search}` : null;
  } catch {
    return null;
  }
}

let launchFollowed = false;

/** In the desktop app: goes to the page a sprocket:// link names, at launch and while open. */
export function followDeepLinks(go: (path: string) => void): () => void {
  if (!isDesktop()) return () => {};
  let stopped = false;
  let unlisten: (() => void) | undefined;
  const follow = (urls: string[] | null) => {
    const path = urls?.map(pathOf).find((p) => p !== null);
    if (path && !stopped) go(path);
  };
  void import("@tauri-apps/plugin-deep-link").then(async ({ getCurrent, onOpenUrl }) => {
    if (!launchFollowed) {
      launchFollowed = true;
      follow(await getCurrent());
    }
    const off = await onOpenUrl(follow);
    if (stopped) off();
    else unlisten = off;
  });
  return () => {
    stopped = true;
    unlisten?.();
  };
}
