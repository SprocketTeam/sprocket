import { createRequest } from "../extensions/requests.ts";
import { parseSettingsFile } from "./schema.ts";
import { planImport, type AppliedSection, type ImportPlan } from "./sections.ts";

export const exportSettingsRequest = createRequest(false);
export const importSettingsRequest = createRequest(false);

export type ImportStep =
  | { kind: "pick"; error?: string }
  | { kind: "choose"; name: string; plan: ImportPlan }
  | { kind: "done"; results: AppliedSection[] };

export const importStep = createRequest<ImportStep>({ kind: "pick" });

/** Reads a settings file, and shows what can be imported from it or why nothing can. */
export async function importSettingsFile(file: Pick<File, "name" | "text">) {
  const parsed = parseSettingsFile(await file.text());
  const plan = parsed.ok ? planImport(parsed.file) : undefined;
  importStep.set(
    !parsed.ok
      ? { kind: "pick", error: parsed.error }
      : plan!.entries.length
        ? { kind: "choose", name: file.name, plan: plan! }
        : { kind: "pick", error: "The file has no settings Sprocket can use." },
  );
  importSettingsRequest.set(true);
}
