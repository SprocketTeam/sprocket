import type { Analysis } from "../../project/store.ts";

/** The block's line in the TypeScript view, so a breakpoint reads like code. */
export function lineOf(analysis: Analysis | undefined, blockId: string, shown = analysis?.text) {
  if (!analysis || !shown) return undefined;
  const ids = [blockId, ...[...analysis.aliases].filter(([, b]) => b === blockId).map(([n]) => n)];
  const line = ids.map((id) => shown.lines.get(id)).find((l) => l !== undefined);
  if (line === undefined) return undefined;
  return { line, text: shown.code.split("\n")[line - 1]?.trim() ?? "" };
}
