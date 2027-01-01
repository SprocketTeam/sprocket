import { formatColor, parseColor } from "@sprocket/ui/chrome/color-picker";
import { allNodes, type Project } from "./model.ts";

const COLOR = /^(#[\da-f]{3,8}|(rgb|hsl)a?\([^()]+\))$/i;

/** The colors its nodes and styles use, the most used first, as hex. */
export function projectColors(project: Project, most = 16): string[] {
  const uses = new Map<string, number>();
  const count = (value: unknown) => {
    if (Array.isArray(value)) return value.forEach(count);
    if (typeof value !== "string" || !COLOR.test(value.trim())) return;
    const color = parseColor(value);
    if (!color?.a) return;
    const hex = formatColor(color, "hex");
    uses.set(hex, (uses.get(hex) ?? 0) + 1);
  };
  for (const scene of project.scenes)
    for (const node of allNodes(scene.root)) Object.values(node.props).forEach(count);
  for (const style of project.styles ?? []) Object.values(style.props).forEach(count);
  return [...uses]
    .sort((a, b) => b[1] - a[1])
    .slice(0, most)
    .map(([color]) => color);
}
