/** An SVG picture of this size. */
export const svg = (w: number, h: number, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}">${body}</svg>`;

/** Pixel art: one letter per pixel, colored by `colors`; a space is empty. */
export function pixels(rows: string[], colors: Record<string, string>): string {
  const width = Math.max(...rows.map((r) => r.length));
  let body = "";
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length;) {
      const letter = row[x]!;
      let end = x + 1;
      while (row[end] === letter) end++;
      if (colors[letter])
        body += `<rect x="${x}" y="${y}" width="${end - x}" height="1" fill="${colors[letter]}"/>`;
      x = end;
    }
  });
  return svg(width, rows.length, `<g shape-rendering="crispEdges">${body}</g>`);
}
