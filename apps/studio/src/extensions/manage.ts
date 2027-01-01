import { plural, type Extension, type ExtensionDependency } from "@sprocket/lang";
import { openExtension } from "../editor/shell/dock/dock.ts";
import { showError } from "../editor/shell/notifications.ts";
import { store } from "../project/store.ts";
import { reloadNow } from "./devLoop.ts";
import {
  dependencyHere,
  OUTSIDE_OFF,
  prepareDependency,
  prepareFromUrl,
  reloadable,
  restart,
  type CatalogEntry,
} from "./installed.ts";
import { installRequest } from "./requests.ts";

/** Why Academy, Cloud, and Devtools have no Disable. */
export const ALWAYS_ON = "Sprocket needs this extension.";

const failed = (title: string, error: unknown) =>
  showError({ title, detail: error instanceof Error ? error.message : undefined });

export async function updateExtension(extension: Extension) {
  try {
    await reloadNow(extension.id);
  } catch (error) {
    failed(`Couldn't update ${extension.name}`, error);
  }
}

export async function reloadExtension(extension: Extension) {
  try {
    await restart(extension.id);
  } catch (error) {
    failed(`Couldn't reload ${extension.name}`, error);
  }
}

/** Why Auto-Update can't be changed. Ones that come with Sprocket update with it. */
export function noAutoUpdate({ extension, problem }: CatalogEntry): string | undefined {
  if (extension.builtIn) return "Built-in extensions update with Sprocket.";
  if (problem === OUTSIDE_OFF) return OUTSIDE_OFF;
  return reloadable(extension.id) ? undefined : "It was imported from a file.";
}

interface Confirm {
  title: string;
  description?: string;
  action: string;
}

/** Asked before it leaves this project; nothing to ask when no block needs it. */
export function removeConfirm(extension: Extension, uses: number): Confirm | undefined {
  if (!uses) return undefined;
  return {
    title: `Remove ${extension.name} from this project?`,
    description: `${plural(uses, "block")} in this project ${uses === 1 ? "uses" : "use"} it, and won't work until you add it again.`,
    action: "Remove",
  };
}

const listed = new Intl.ListFormat("en");

/** Installed extensions that can't work without it. */
export const neededFor = (id: string, all: readonly CatalogEntry[]) =>
  all
    .filter(({ extension: e }) => e.dependencies?.some((d) => d.id === id && !d.optional))
    .map(({ extension: e }) => e.name);

/** Uninstalling leaves every project as it is, so this says what stops working. */
export function uninstallConfirm(
  extension: Extension,
  { added, uses, neededFor: others }: { added: boolean; uses: number; neededFor: string[] },
): Confirm {
  const breaks = [
    uses > 0
      ? `${plural(uses, "block")} in this project ${uses === 1 ? "uses" : "use"} it, and won't work until you install it again.`
      : added && "It stays in this project's list, for when you install it again.",
    others.length > 0 &&
      `${listed.format(others)} ${others.length === 1 ? "needs" : "need"} it to work.`,
  ].filter(Boolean);
  return {
    title: `Uninstall ${extension.name}?`,
    ...(breaks.length && { description: breaks.join(" ") }),
    action: "Uninstall",
  };
}

export const removeFromProject = (id: string) => store.removeExtension(id);

/** Opens what an extension needs, or the review to install it. */
export async function openDependency(extension: Extension, dependency: ExtensionDependency) {
  const here = dependencyHere(dependency);
  if (here) return openExtension(here.id, here.name);
  await installDependency(extension, dependency);
}

export async function installDependency(extension: Extension, dependency: ExtensionDependency) {
  try {
    installRequest.set(await prepareDependency(extension, dependency));
  } catch (error) {
    failed(`Couldn't install ${dependency.id}`, error);
  }
}

/** For one that the project uses and that isn't here. */
export async function installMissing(id: string, url: string) {
  try {
    installRequest.set(await prepareFromUrl(url));
  } catch (error) {
    failed(`Couldn't install ${id}`, error);
  }
}
