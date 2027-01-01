import { projectFileUrl, SHARE_ID, shareFileUrl, shareUrl, templateUrl } from "@sprocket/course";
import { setSharedMatch } from "../networking/matchPlace.ts";
import { fromFile } from "../project/files.ts";
import { assetsOf, holdAssetBytes } from "../project/assets.ts";
import { store } from "../project/store.ts";
import { makeTemplate } from "../project/templateFetch.ts";
import { TEMPLATE_INFO } from "../project/templateList.ts";

export interface EmbedSource {
  /** The site a project file comes from, shown because it isn't Sprocket's. */
  host?: string;
  /** Opens the project in Sprocket. Missing on a shared project's own page, which has the link. */
  link?: string;
  /** The page people open to play it, when that isn't this one. */
  page?: string;
  autoplay: boolean;
  load(): Promise<void>;
}

const MAX_BYTES = 50 * 1024 * 1024;

export class EmbedError extends Error {}

function webAddress(typed: string): URL | undefined {
  try {
    const url = new URL(typed);
    return url.protocol === "https:" || url.protocol === "http:" ? url : undefined;
  } catch {
    return undefined;
  }
}

async function loadShared(url: URL, share: string) {
  const response = await fetch(url, { credentials: "omit" }).catch(() => undefined);
  if (!response)
    throw new EmbedError("Couldn't download the project. Check your internet connection.");
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new EmbedError(body?.error ?? "Couldn't download the project.");
  }
  setSharedMatch(share, Number(response.headers.get("x-share-version")) || 0);
  await openFile(url, response);
}

async function loadFile(url: URL) {
  const response = await fetch(url, { credentials: "omit" }).catch(() => undefined);
  if (!response)
    throw new EmbedError(`Couldn't download the project. ${url.host} has to allow other sites.`);
  if (!response.ok) throw new EmbedError("The project file isn't there.");
  await openFile(url, response);
}

async function openFile(url: URL, response: Response) {
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.byteLength > MAX_BYTES) throw new EmbedError("The project file is too big.");
  const name = decodeURIComponent(url.pathname.split("/").pop() ?? "") || "This file";
  const { project, files } = fromFile(bytes, name);
  for (const asset of assetsOf(project)) {
    const data = files[asset.id];
    if (data)
      holdAssetBytes(
        store.state.workspace,
        asset.id,
        new Blob([data as Uint8Array<ArrayBuffer>], { type: asset.type }),
      );
  }
  store.loadFromFile(project, "Open");
}

/** What an embed's address asks for, or nothing when it names no project. */
export function embedSource(search: string, origin: string): EmbedSource | undefined {
  const params = new URLSearchParams(search);
  const autoplay = params.has("autoplay");
  const template = TEMPLATE_INFO.find((t) => t.id === params.get("template"));
  if (template)
    return {
      link: templateUrl(template.id, origin),
      autoplay,
      load: async () => {
        const project = await makeTemplate(template.id);
        // Templates are Untitled until someone names their copy.
        store.loadFromFile({ ...project, name: template.name }, "Open");
      },
    };
  const share = params.get("share") ?? "";
  if (SHARE_ID.test(share))
    return {
      ...(!params.has("page") && { link: shareUrl(share, origin) }),
      page: shareUrl(share, origin),
      autoplay,
      load: () => {
        const file = new URL(shareFileUrl(share, origin));
        // Sprocket's own page has one, for a project that needs a sign-in (ADR 0102).
        const pass = params.get("pass");
        if (pass) file.searchParams.set("pass", pass);
        // Its owner is looking, which isn't a view (ADR 0116).
        if (params.has("own")) file.searchParams.set("own", "");
        return loadShared(file, share);
      },
    };
  const file = webAddress(params.get("project") ?? "");
  return (
    file && {
      host: file.host,
      link: projectFileUrl(file.href, origin),
      autoplay,
      load: () => loadFile(file),
    }
  );
}
