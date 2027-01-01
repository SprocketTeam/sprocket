import { plural, type Extension } from "@sprocket/lang";
import { findPoint } from "./points.ts";

export function contributionSummary(extension: Extension): string[] {
  const { blocks, commands, statusBar, panels, themes, workspaces, ...points } =
    extension.contributes;
  const pointLines = Object.entries(points).flatMap(([kind, items]) => {
    if (!items?.length) return [];
    const names = (items as { id: string; title?: unknown }[]).map((i) =>
      typeof i.title === "string" ? i.title : i.id,
    );
    return [`${findPoint(kind)?.point.title ?? kind}: ${names.join(", ")}`];
  });
  const defines = extension.contributionPoints?.length
    ? [`Lets other extensions add: ${extension.contributionPoints.map((p) => p.title).join(", ")}`]
    : [];
  return [
    blocks?.length && plural(blocks.length, "block"),
    commands?.length && `Commands: ${commands.map((c) => c.title).join(", ")}`,
    panels?.length && `Panels: ${panels.map((p) => p.title).join(", ")}`,
    themes?.length && `Themes: ${themes.map((t) => t.label).join(", ")}`,
    workspaces?.length && `Workspaces: ${workspaces.map((w) => w.title).join(", ")}`,
    statusBar?.length && plural(statusBar.length, "status bar item"),
    ...pointLines,
    ...defines,
  ].filter((line): line is string => !!line);
}

/** Everything it adds, plus the points it defines for others. */
export function contributionCount(extension: Extension): number {
  const items = Object.values(extension.contributes).reduce(
    (sum, list) => sum + (list?.length ?? 0),
    0,
  );
  return items + (extension.contributionPoints?.length ?? 0);
}
