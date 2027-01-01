import { notFound } from "@tanstack/react-router";
import { load } from "../loading.ts";
import { prepareProject } from "../project/prepare.ts";
import { store } from "../project/store.ts";
import { openLink } from "./host.ts";
import { extensionSteps, extensionsReady } from "./installed.ts";

/** Loads the studio, then lets the extension open the workspace its link points to. */
export async function loadLink(extension: string, path: string) {
  await load([["Loading editor", () => import("../studio.tsx")], ...extensionSteps()]);
  await extensionsReady();
  if (!(await openLink(extension, path))) throw notFound();
  await prepareProject();
  return { title: store.state.owner?.title ?? "Sprocket" };
}
