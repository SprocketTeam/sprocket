import { cn } from "@sprocket/ui/lib/utils";
import { matchRanges, matchSegments } from "../lib/match.ts";

/** Text with the part that matched a search marked. Several words are each marked where they are. */
export function Matched({
  text,
  query,
  mode = "contains",
  className,
}: {
  text: string;
  query: string;
  mode?: "contains" | "startsWith" | "fuzzy";
  className?: string;
}) {
  const q = query.trim();
  if (!q) return text;
  let ranges = matchRanges(text, q, mode);
  if (!ranges.length)
    ranges = q
      .split(/\s+/)
      .flatMap((word) => matchRanges(text, word, "contains"))
      .toSorted((a, b) => a.start - b.start)
      .filter((r, i, all) => i === 0 || r.start >= all[i - 1]!.end);
  if (!ranges.length) return text;
  // In one element, so a row that lays out its children with gaps keeps the text together.
  return (
    <span>
      {matchSegments(text, ranges).map((part, i) =>
        part.match ? (
          <mark key={i} className={cn("rounded-xs bg-primary/25 text-fg", className)}>
            {part.text}
          </mark>
        ) : (
          part.text
        ),
      )}
    </span>
  );
}
