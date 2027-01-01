import type { SceneInfo, TextSpans, ViewLanguage } from "@sprocket/lang";
import type { NodeScript } from "../../project/model.ts";
import type { Analysis } from "../../project/store.ts";

function idsOf(analysis: Analysis, blockId: string) {
  return [blockId, ...[...analysis.aliases].filter(([, b]) => b === blockId).map(([n]) => n)];
}

export function lineOfBlock(
  analysis: Analysis | undefined,
  lines: ReadonlyMap<string, number>,
  blockId: string,
) {
  if (!analysis) return undefined;
  return idsOf(analysis, blockId)
    .map((id) => lines.get(analysis.statementOf.get(id) ?? id))
    .find((line) => line !== undefined);
}

/** Where a block's own code starts in the text, or its line's first character when that isn't known. */
export function offsetOfBlock(
  analysis: Analysis | undefined,
  text: string,
  lines: ReadonlyMap<string, number>,
  spans: TextSpans | undefined,
  blockId: string,
) {
  if (!analysis) return undefined;
  for (const id of idsOf(analysis, blockId)) {
    const span = spans?.get(id);
    if (span) return span.from;
  }
  const line = lineOfBlock(analysis, lines, blockId);
  if (!line) return undefined;
  const before = text.split("\n", line);
  const last = before.pop() ?? "";
  return before.reduce((at, l) => at + l.length + 1, 0) + last.search(/\S|$/);
}

/** Where each block is in code that was printed from it. */
export function printedSpans(
  language: ViewLanguage,
  code: string,
  script: NodeScript,
  scene: SceneInfo | undefined,
): TextSpans | undefined {
  const read = language.parse?.(code, {
    scene,
    className: script.name,
    previous: script.program,
  });
  return read && "spans" in read ? read.spans : undefined;
}
