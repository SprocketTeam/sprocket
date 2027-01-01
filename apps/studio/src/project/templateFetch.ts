import { accountServer } from "../account/desktopAccount.ts";
import type { Project } from "./model.ts";
import { LOCAL_TEMPLATES, templateInfo } from "./templateList.ts";

export const TEMPLATE_OFFLINE = "Couldn't download this template. Check your internet connection.";

/** A new project from a template: the empty ones are built here, the rest come from the server. */
export async function makeTemplate(id: string): Promise<Project> {
  const info = templateInfo(id);
  const local = LOCAL_TEMPLATES[info.id];
  if (local) return { ...local(), type: info.type };
  const response = await fetch(`${accountServer()}/api/templates/${encodeURIComponent(info.id)}`);
  if (!response.ok) throw new Error(TEMPLATE_OFFLINE);
  return (await response.json()) as Project;
}

/** A project that should exist but doesn't: an empty one of the template's type, since it can't wait for the network. */
export function makeTemplateNow(id: string | undefined): Project {
  const info = templateInfo(id);
  const local =
    LOCAL_TEMPLATES[info.id] ?? LOCAL_TEMPLATES[info.type === "game" ? "empty-game" : "empty"]!;
  return { ...local(), type: info.type };
}

const fetched = new Map<string, Promise<Blob | undefined>>();

// `platformer-` is on the art of templates made before December 2026.
const TEMPLATE_ASSET = /^(template|platformer)-/;

/** A template's picture, sound or font, from the server the first time it's needed. */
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
