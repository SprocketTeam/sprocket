// Star Rush's pictures, drawn as SVG: a small comet creature in a color per player, and the night
// sky they race in.

export const RACER_COLORS = [
  { main: "#4dabf7", light: "#d0ebff", dark: "#1864ab" },
  { main: "#ff6b6b", light: "#ffe3e3", dark: "#a51111" },
  { main: "#51cf66", light: "#d3f9d8", dark: "#2b8a3e" },
  { main: "#cc5de8", light: "#f3d9fa", dark: "#862e9c" },
  { main: "#ff922b", light: "#ffe8cc", dark: "#b34700" },
  { main: "#22b8cf", light: "#c5f6fa", dark: "#0b7285" },
  { main: "#f783ac", light: "#ffdeeb", dark: "#a61e4d" },
  { main: "#adb5bd", light: "#f8f9fa", dark: "#495057" },
];

const racer = ({
  main,
  light,
  dark,
}: (typeof RACER_COLORS)[number]) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
<path d="M16 3.2c1.6-2.4 5-2.6 6-1.2-2 .2-3 1.4-3.4 2.8z" fill="${dark}"/>
<circle cx="16" cy="17" r="12.5" fill="${main}" stroke="${dark}" stroke-width="1.6"/>
<path d="M6.5 21.5a10.5 10.5 0 0 0 19 0c-5.5 3-13.5 3-19 0z" fill="${dark}" opacity=".35"/>
<ellipse cx="11.5" cy="9.5" rx="4" ry="2.2" transform="rotate(-28 11.5 9.5)" fill="${light}" opacity=".8"/>
<ellipse cx="11.8" cy="16.5" rx="3.2" ry="3.8" fill="#fff"/>
<ellipse cx="20.2" cy="16.5" rx="3.2" ry="3.8" fill="#fff"/>
<circle cx="12.6" cy="17" r="1.7" fill="#212529"/>
<circle cx="19.4" cy="17" r="1.7" fill="#212529"/>
<path d="M13.5 22.3q2.5 2 5 0" stroke="#212529" stroke-width="1.3" fill="none" stroke-linecap="round"/>
</svg>`;

// Scattered by a fixed rule, so the sky is the same every time.
const specks = Array.from({ length: 70 }, (_, i) => {
  const x = (i * 137.5) % 480;
  const y = (i * 89.3) % 360;
  const size = 0.5 + ((i * 7) % 5) * 0.22;
  return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${size.toFixed(2)}" opacity="${(0.3 + ((i * 3) % 7) / 10).toFixed(1)}"/>`;
}).join("");

const NIGHT = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 360">
<defs><linearGradient id="n" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0b1236"/><stop offset="1" stop-color="#243a7a"/></linearGradient></defs>
<rect width="480" height="360" fill="url(#n)"/>
<g fill="#fff">${specks}</g>
<circle cx="404" cy="78" r="30" fill="#ffe8cc"/>
<g fill="#f2cfa4"><circle cx="394" cy="70" r="6"/><circle cx="414" cy="86" r="8"/><circle cx="411" cy="64" r="3"/></g>
<path d="M0 326c60-22 120-18 180-4s120 14 180-6 90-14 120-4v48H0z" fill="#1a2a5e"/>
<path d="M0 342c70-14 130-8 200 0s140 6 280-8v26H0z" fill="#131f4a"/>
</svg>`;

export const STAR_RUSH_ART = {
  racer1: racer(RACER_COLORS[0]!),
  racer2: racer(RACER_COLORS[1]!),
  racer3: racer(RACER_COLORS[2]!),
  racer4: racer(RACER_COLORS[3]!),
  racer5: racer(RACER_COLORS[4]!),
  racer6: racer(RACER_COLORS[5]!),
  racer7: racer(RACER_COLORS[6]!),
  racer8: racer(RACER_COLORS[7]!),
  nightSky: NIGHT,
};
