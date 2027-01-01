import { accountSite } from "../../account/client.ts";
import { accountServer } from "../../account/desktopAccount.ts";
import { CLOUD_KIND } from "../../cloud/blocks.ts";
import { createRequest } from "../../extensions/requests.ts";
import { keptKinds } from "../../extensions/variables.ts";
import { appIdOf } from "../../project/appId.ts";
import type { ExportedApp } from "../../player/data.ts";
import { readChoices, type Choices } from "../../project/export/platforms.ts";
import type { Project } from "../../project/model.ts";
import { store } from "../../project/store.ts";
import { notify, showError } from "../shell/notifications.ts";

/** True while the file is being built, which the status bar shows. */
export const exporting = createRequest(false);

/** The Export dialog. */
export const exportRequest = createRequest(false);

/** People can sign in to the page when it uses Cloud variables and has an app ID (ADR 0065). */
export function exportedApp(project: Project): ExportedApp | undefined {
  const id = appIdOf(project);
  if (!id || !project.id || !keptKinds(project).has(CLOUD_KIND)) return undefined;
  return { id, project: project.id, site: accountSite(), studio: accountServer() };
}

/** Builds the open project for a platform and saves it. True once it's saved, false if they cancel. */
export async function exportProject(choices: Choices): Promise<boolean> {
  if (exporting.get()) return false;
  exporting.set(true);
  try {
    store.flushSave();
    const { workspace, project } = store.state;
    const { buildExport, saveExport } = await import("../../project/export/build.ts");
    const built = await buildExport(workspace, project, choices, exportedApp(project));
    const file = await saveExport(built);
    if (!file) return false;
    notify(
      built.missing.length
        ? {
            title: `Exported ${file} without some files`,
            detail: `Couldn't get ${new Intl.ListFormat("en").format(built.missing)}. Check your internet connection and export again.`,
            kind: "warning",
          }
        : { title: `Exported ${file}`, kind: "success" },
    );
    return true;
  } finally {
    exporting.set(false);
  }
}

/** One HTML file, without the dialog. */
export async function exportAsHtml() {
  try {
    await exportProject({ ...readChoices(store.state.project.export), platform: "html" });
  } catch (error) {
    showError({ title: "Couldn't export", detail: String(error) });
  }
}
