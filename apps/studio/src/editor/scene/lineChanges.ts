import { diffLines } from "../../project/changes.ts";
import type { LineChange } from "./codeView.ts";

/** Runs of lines that differ from `before`, numbered in `after`; the shared start and end are skipped first. */
export function changesSince(before: string, after: string): LineChange[] {
  if (before === after) return [];
  const a = before.split("\n");
  const b = after.split("\n");
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let end = 0;
  while (
    end < a.length - start &&
    end < b.length - start &&
    a[a.length - 1 - end] === b[b.length - 1 - end]
  )
    end++;
  const middle = diffLines(
    a.slice(start, a.length - end).join("\n"),
    b.slice(start, b.length - end).join("\n"),
  );
  const changes: LineChange[] = [];
  let line = start;
  let run: { added: number; removed: string[]; from: number } | null = null;
  const finish = () => {
    if (!run) return;
    const { added, removed, from } = run;
    if (added === 0) {
      const above = from === 0;
      const at = Math.max(from, 1);
      changes.push({ from: at, to: at, kind: "deleted", removed, ...(above && { above }) });
    } else
      changes.push({
        from: from + 1,
        to: from + added,
        kind: removed.length ? "modified" : "added",
        removed,
      });
    run = null;
  };
  for (const d of middle) {
    if (d.kind === "same") {
      finish();
      line++;
      continue;
    }
    run ??= { added: 0, removed: [], from: line };
    if (d.kind === "added") {
      run.added++;
      line++;
    } else run.removed.push(d.text);
  }
  finish();
  return changes;
}
