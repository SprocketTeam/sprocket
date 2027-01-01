// The pictures of the templates that aren't made yet: small flat scenes, 320 by 180. Colors are
// written out so a scene never needs an id, which two copies on one page would share.

const rect = (x: number, y: number, w: number, h: number, fill: string, r = 0) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`;
const circle = (x: number, y: number, r: number, fill: string) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;

const slime = (x: number, y: number, color = "#be4bdb") =>
  `<g transform="translate(${x} ${y})"><path d="M-15 12c0-16 6-24 15-24s15 8 15 24z" fill="${color}"/><circle cx="-5" cy="0" r="3" fill="#fff"/><circle cx="6" cy="0" r="3" fill="#fff"/><circle cx="-5" cy="1" r="1.5" fill="#212529"/><circle cx="6" cy="1" r="1.5" fill="#212529"/></g>`;

const lines = (x: number, y: number, widths: number[], fill: string, gap = 12, h = 5) =>
  widths.map((w, i) => rect(x, y + i * gap, w, h, fill, h / 2)).join("");

const tree = (x: number, y: number) =>
  `${rect(x - 3, y, 6, 12, "#7c4a21")}${circle(x, y - 8, 14, "#2f9e44")}${circle(x - 4, y - 12, 6, "#40c057")}`;

export const SCENES = {
  adventure: `${rect(0, 0, 320, 180, "#8ce99a")}<path d="M0 120c60-20 90 20 150-6s80-70 170-60v32c-70-8-90 34-150 58S60 134 0 152z" fill="#ffe8a3"/><path d="M230 180c-6-30 20-46 90-40v40z" fill="#4dabf7"/>${tree(40, 60)}${tree(84, 38)}${tree(290, 40)}${tree(120, 164)}${tree(208, 40)}<g transform="translate(168 100)">${rect(-9, -4, 18, 20, "#e8590c", 5)}${circle(0, -12, 9, "#ffd8a8")}<path d="M-10-13c0-14 20-14 20 0z" fill="#7c4a21"/></g>${rect(250, 74, 24, 16, "#9c6b3f", 3)}${rect(250, 80, 24, 3, "#ffd43b")}`,
  towers: `${rect(0, 0, 320, 180, "#5c940d")}<path d="M-10 50h110v80h110V50h120" fill="none" stroke="#e6c88a" stroke-width="28" stroke-linejoin="round"/>${[
    [58, 104],
    [156, 78],
    [256, 104],
  ]
    .map(
      ([x, y]) =>
        `${circle(x!, y!, 19, "#495057")}${circle(x!, y!, 13, "#adb5bd")}${rect(x! - 3, y! - 24, 6, 24, "#212529", 2)}`,
    )
    .join(
      "",
    )}${slime(30, 48, "#f03e3e")}${slime(98, 86, "#f03e3e")}${circle(156, 44, 3, "#212529")}`,
  puzzle: `${rect(0, 0, 320, 180, "#1864ab")}${Array.from({ length: 28 }, (_, i) => rect(76 + (i % 7) * 24, 42 + Math.floor(i / 7) * 24, 22, 22, ["#ffd43b", "#ff6b6b", "#63e6be", "#da77f2", "#1c7ed6"][(i * 5 + Math.floor(i / 7) * 2) % 5]!, 6)).join("")}`,
  kart: `${rect(0, 0, 320, 180, "#ffc078")}<circle cx="160" cy="76" r="30" fill="#ff8787"/><path d="M0 84 60 48l44 36zM230 84l50-44 60 44z" fill="#9775fa"/>${rect(0, 84, 320, 96, "#69db7c")}<path d="M148 84h24l130 96H18z" fill="#495057"/><path d="M158 96h4l4 22h-12zM153 130h14l5 26h-24z" fill="#fff"/><g transform="translate(160 142)">${rect(-30, -4, 60, 20, "#e03131", 8)}${rect(-38, 2, 14, 20, "#212529", 4)}${rect(24, 2, 14, 20, "#212529", 4)}${circle(0, -12, 11, "#ffd43b")}</g>`,
  quiz: `${rect(0, 0, 320, 180, "#5f3dc4")}${rect(60, 24, 200, 40, "#fff", 10)}${lines(84, 38, [152], "#5f3dc4", 12, 7)}${rect(60, 78, 94, 34, "#ff6b6b", 9)}${rect(166, 78, 94, 34, "#339af0", 9)}${rect(60, 122, 94, 34, "#fcc419", 9)}${rect(166, 122, 94, 34, "#40c057", 9)}<path d="m203 139 7 7 13-14" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
  shop: `${rect(0, 0, 320, 180, "#fff0f6")}${[0, 1, 2]
    .map((i) => {
      const x = 34 + i * 88;
      return `${rect(x, 34, 76, 112, "#fff", 10)}${rect(x + 8, 42, 60, 52, ["#ffdeeb", "#d0ebff", "#fff3bf"][i]!, 6)}${lines(x + 8, 104, [48, 30], "#ced4da")}${rect(x + 46, 124, 22, 14, "#e64980", 7)}`;
    })
    .join(
      "",
    )}<path d="M62 56h16v28H62z" fill="#e64980"/>${circle(158, 68, 14, "#1c7ed6")}<path d="m230 84 16-30 16 30z" fill="#f59f00"/>`,
  portfolio: `${rect(0, 0, 320, 180, "#0ca678")}<path d="M0 180 320 60v120z" fill="#087f5b"/><text x="28" y="82" font-family="Geist Variable, sans-serif" font-size="38" font-weight="700" fill="#fff">Hi, I'm Ada.</text>${lines(30, 98, [150, 112], "#96f2d7", 13, 6)}${rect(30, 132, 74, 24, "#fff", 12)}`,
  empty: `${rect(0, 0, 320, 180, "#262626")}<g stroke="#404040" stroke-width="1">${Array.from({ length: 9 }, (_, i) => `<path d="M${32 * (i + 1)} 0v180"/>`).join("")}${Array.from({ length: 5 }, (_, i) => `<path d="M0 ${32 * (i + 1) - 6}h320"/>`).join("")}</g><path d="M160 74v32M144 90h32" stroke="#a3a3a3" stroke-width="4" stroke-linecap="round"/>`,
} as const;

export type SceneName = keyof typeof SCENES;
