import type { GridCell } from "@sprocket/lang";

function field(text: string) {
  // A spreadsheet runs a cell starting with = + - @ as a formula, and file names come from students.
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

export function gridCsv(columns: string[], rows: GridCell[][]) {
  return [columns, ...rows]
    .map((row) => row.map((cell) => field(typeof cell === "string" ? cell : cell.status)).join(","))
    .join("\r\n");
}
