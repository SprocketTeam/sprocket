import "./storage.ts";
import "./player.css";
import { createRoot } from "react-dom/client";
import "./extensions.ts";
import { assetsOf, holdAssetBytes } from "../project/assets.ts";
import { LOADING_ID, PLAYER_DATA_ID, type ExportedApp, type ExportedAssets } from "./data.ts";
import { setExportedNamespace } from "../editor/projects/storage.ts";
import { holdIcons, type IconPaths } from "../project/icons.ts";
import type { Project } from "../project/model.ts";
import { setLinkRule } from "../links/rule.ts";
import { store } from "../project/store.ts";
import { AccountButton } from "./AccountButton.tsx";
import { CloudSync, keepOnDevice } from "./cloudSync.ts";
import { Embed } from "./Embed.tsx";
import { later, pageLink, setProjectLink } from "./link.ts";
import { Player } from "./Player.tsx";
import { canSignIn } from "./signIn.ts";

function setPageLink(reserved: string[] = []) {
  const inApp = "__TAURI_INTERNALS__" in window;
  const show = (query: string) => {
    const url = new URL(location.href);
    url.search = query;
    history.replaceState(history.state, "", url);
  };
  // A file or an app's page has no address to show them in.
  const write = !inApp && /^https?:$/.test(location.protocol) ? later(show) : undefined;
  setProjectLink(pageLink(location.href, inApp, { reserved, write }));
}

interface Data {
  project: Project;
  assets: ExportedAssets;
  /** The outlines of the icons it uses. Pages without any have none. */
  icons?: IconPaths;
  /** The workspace it was exported from, which keeps its saved data apart. Older pages have none. */
  storage?: string;
  /** Only with Cloud variables and an app ID. */
  app?: ExportedApp;
}

async function start() {
  const root = document.getElementById("root")!;
  if (root.dataset.embed !== undefined) {
    // An embed has no account (src/routes/embed.ts).
    keepOnDevice();
    return createRoot(root).render(<Embed />);
  }
  setLinkRule({ get: () => "exported" });
  const raw = document.getElementById(PLAYER_DATA_ID)?.textContent;
  if (!raw) return;
  const { project, assets, icons = {}, storage = "", app }: Data = JSON.parse(raw);
  setExportedNamespace(storage);
  holdIcons(icons);
  const types = new Map(assetsOf(project).map((asset) => [asset.id, asset.type]));
  const loaded = await Promise.all(
    Object.entries(assets).map(async ([id, url]) => {
      const response = await fetch(url).catch(() => undefined);
      if (!response?.ok) return false;
      // Some web hosts send the wrong type.
      const blob = await response.blob();
      holdAssetBytes(
        store.state.workspace,
        id,
        blob.slice(0, blob.size, types.get(id) ?? blob.type),
      );
      return true;
    }),
  );
  // A page opened from a folder can't read the files beside it.
  if (location.protocol === "file:" && loaded.length > 0 && !loaded.some(Boolean)) {
    document.getElementById(LOADING_ID)?.remove();
    root.textContent =
      "These files have to be on a website. To open the project from a file, export it as a Web Page.";
    return;
  }
  store.loadFromFile(project, "Open");
  if (!app || !canSignIn()) {
    setPageLink();
    keepOnDevice();
    return createRoot(root).render(<Player />);
  }
  const sync = new CloudSync(app);
  const problem = await sync.start().then(
    () => undefined,
    (error: Error) => error.message,
  );
  // Signing in just put back the address the page had before.
  setPageLink(["code", "state"]);
  createRoot(root).render(
    <>
      <Player />
      <AccountButton sync={sync} problem={problem} />
    </>,
  );
}

void start();
