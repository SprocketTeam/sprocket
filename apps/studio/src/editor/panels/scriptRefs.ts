import { folderPath } from "../../project/folders.ts";
import { findScript, type Project } from "../../project/model.ts";
import { shownText } from "../../project/codeLayout.ts";
import type { Analysis } from "../../project/store.ts";
import { showBlock } from "../shell/dock/dock.ts";

export const reveal = showBlock;

// Where a problem is, in words someone can paste elsewhere and still find it.
export function describeProblem(
  project: Project,
  analysis: Analysis | undefined,
  p: { scriptId: string; blockId: string; message: string },
) {
  const ref = findScript(project, p.scriptId);
  if (!ref) return p.message;
  const stmt = analysis?.statementOf.get(p.blockId) ?? p.blockId;
  const shown = shownText(project, p.scriptId, analysis);
  const line = shown?.lines.get(stmt);
  const where = ref.file
    ? `${folderPath(project, ref.file.folder)}${ref.script.name}.ts`
    : ref.base
      ? `${ref.script.name}.ts on every ${ref.base}`
      : `${ref.script.name}.ts on ${ref.node.name} in ${folderPath(project, ref.scene.folder)}${ref.scene.name}`;
  const code = line && shown?.code.split("\n")[line - 1]?.trim();
  return [`${where}${line ? `, line ${line}` : ""}: ${p.message}`, code && `  \`${code}\``]
    .filter(Boolean)
    .join("\n");
}

export const scriptFile = (project: Project, scriptId: string) =>
  `${findScript(project, scriptId)?.script.name ?? "?"}.ts`;
