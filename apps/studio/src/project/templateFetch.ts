import { accountServer } from "../account/desktopAccount.ts";
import type { Project } from "./model.ts";
import { LOCAL_TEMPLATES, templateInfo } from "./templateList.ts";

export const TEMPLATE_OFFLINE = "Couldn't download this template. Check your internet connection.";

const fetched = new Map<string, Promise<Blob | undefined>>();

/** A new project from a template: the empty ones are built here, the rest are `.sprocket` files with their pictures and sounds. */
export async function makeTemplate(id: string): Promise<Project> {
  const info = templateInfo(id);
  const local = LOCAL_TEMPLATES[info.id];
  if (local) return { ...local(), type: info.type };
  const response = await fetch(
    `${accountServer()}/api/templates/${encodeURIComponent(info.id)}.sprocket`,
  ).catch(() => undefined);
  if (!response?.ok) throw new Error(TEMPLATE_OFFLINE);
  const bytes = new Uint8Array(await response.arrayBuffer());
  // It reads files, which read a template's pictures from here.
  const { fromFile } = await import("./files.ts");
  const { project, files } = fromFile(bytes, info.name);
  for (const asset of project.assets ?? []) {
    const data = files[asset.id] as Uint8Array<ArrayBuffer> | undefined;
    if (data) fetched.set(asset.id, Promise.resolve(new Blob([data], { type: asset.type })));
  }
  return { ...project, type: info.type };
}

/** A project that should exist but doesn't: an empty one of the template's type, since it can't wait for the network. */
export function makeTemplateNow(id: string | undefined): Project {
  const info = templateInfo(id);
  const local =
    LOCAL_TEMPLATES[info.id] ?? LOCAL_TEMPLATES[info.type === "game" ? "empty-game" : "empty"]!;
  return { ...local(), type: info.type };
}

// `platformer-` is on the art of templates made before December 2026.
const TEMPLATE_ASSET = /^(template|platformer)-/;

/** A template's picture, sound, or font: out of the file it came in, or from the server for an older project. */
export function templateAsset(id: string): Promise<Blob | undefined> | undefined {
  if (!TEMPLATE_ASSET.test(id)) return undefined;
  let blob = fetched.get(id);
  if (!blob) {
    blob = fetch(`${accountServer()}/api/templates/assets/${encodeURIComponent(id)}`)
      .then((r) => (r.ok ? r.blob() : undefined))
      .catch(() => undefined);
    void blob.then((b) => b || fetched.delete(id));
    fetched.set(id, blob);
  }
  return blob;
}
