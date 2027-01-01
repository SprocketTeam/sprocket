import type { Asset } from "./model.ts";
import { PLATFORMER_ART } from "./platformerArt.ts";
import { RHYTHM_ART } from "./rhythmArt.ts";
import { STAR_RUSH_ART } from "./starRushArt.ts";

// The templates' pictures, drawn as SVG. Their ids are fixed so every project made from the
// template finds the same bytes, wherever it's loaded (`bundledArt` in `assets.ts`).

const FROG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
<ellipse cx="16" cy="30" rx="11" ry="1.6" fill="#000" opacity=".18"/>
<path d="M4.5 21c-3 1.5-2.5 7 1.5 7h6.5l-2.5-5z" fill="#2b8a3e"/>
<path d="M3.5 20.5C3.5 13.5 9 10 16 10s12.5 3.5 12.5 10.5c0 5-5.5 8-12.5 8s-12.5-3-12.5-8z" fill="#40c057"/>
<path d="M9.5 22.5c0-2.3 3.4-3.5 7.5-3.5s8.5 1.2 8.5 3.5-3.6 4.5-8 4.5-8-2.2-8-4.5z" fill="#d3f9d8"/>
<circle cx="12.5" cy="10.5" r="5" fill="#40c057"/>
<circle cx="22" cy="10.5" r="5" fill="#40c057"/>
<circle cx="12.8" cy="10" r="3.4" fill="#fff"/>
<circle cx="22.3" cy="10" r="3.4" fill="#fff"/>
<circle cx="14" cy="10.3" r="1.8" fill="#212529"/>
<circle cx="23.5" cy="10.3" r="1.8" fill="#212529"/>
<circle cx="14.6" cy="9.6" r=".6" fill="#fff"/>
<circle cx="24.1" cy="9.6" r=".6" fill="#fff"/>
<path d="M17.5 17.2q4.5 2.6 8.5-.8" stroke="#1b5e20" stroke-width="1.3" fill="none" stroke-linecap="round"/>
<circle cx="26" cy="15.2" r="1.3" fill="#ff8787" opacity=".75"/>
<path d="M19 26.5h7.5c1.3 0 1.3 2.2 0 2.2H19z" fill="#2b8a3e"/>
</svg>`;

const STAR = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
<polygon points="16.0,2.8 19.6,11.8 29.3,12.5 21.9,18.7 24.2,28.1 16.0,23.0 7.8,28.1 10.1,18.7 2.7,12.5 12.4,11.8" fill="#fcc419" stroke="#e67700" stroke-width="1.6" stroke-linejoin="round"/>
<polygon points="16.0,7.8 18.4,13.6 24.6,14.0 19.8,18.0 21.3,24.1 16.0,20.8 10.7,24.1 12.2,18.0 7.4,14.0 13.6,13.6" fill="#ffe066"/>
<circle cx="13.5" cy="14.5" r="1.1" fill="#fff" opacity=".9"/>
</svg>`;

// 40 by 40 and seamless across, so a platform of any width repeats it.
const GRASS = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40">
<rect width="40" height="40" fill="#8f5b2e"/>
<rect y="30" width="40" height="10" fill="#7a4b24"/>
<circle cx="8" cy="22" r="2" fill="#a9713d"/>
<circle cx="27" cy="27" r="2.5" fill="#a9713d"/>
<circle cx="18" cy="34" r="1.6" fill="#6b4120"/>
<circle cx="35" cy="19" r="1.5" fill="#6b4120"/>
<path d="M0 0h40v11c-3 0-3 3-6.7 3S30 11 26.7 11 23.3 14 20 14s-3.3-3-6.7-3S10 14 6.7 14 3 11 0 11z" fill="#2f9e44"/>
<path d="M0 0h40v8c-3 0-3 2.5-6.7 2.5S30 8 26.7 8s-3.4 2.5-6.7 2.5S16.7 8 13.3 8 10 10.5 6.7 10.5 3 8 0 8z" fill="#51cf66"/>
<rect width="40" height="2.5" fill="#8ce99a"/>
</svg>`;

// 32 by 16 and seamless across.
const LAVA = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 16">
<rect width="32" height="16" fill="#e8590c"/>
<path d="M0 4c4 0 4-3 8-3s4 3 8 3 4-3 8-3 4 3 8 3v4H0z" fill="#ff922b"/>
<path d="M0 3c4 0 4-2.2 8-2.2S12 3 16 3s4-2.2 8-2.2S28 3 32 3v1.6c-4 0-4-2.2-8-2.2s-4 2.2-8 2.2-4-2.2-8-2.2-4 2.2-8 2.2z" fill="#ffd43b"/>
<circle cx="7" cy="10" r="1.6" fill="#ffa94d"/>
<circle cx="22" cy="12" r="1.2" fill="#ffa94d"/>
<circle cx="28" cy="8.5" r=".9" fill="#ffe066"/>
</svg>`;

// One screen of sky with hills, seamless across: wide levels repeat it.
const SKY = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 360">
<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4dabf7"/><stop offset=".75" stop-color="#d0ebff"/></linearGradient></defs>
<rect width="480" height="360" fill="url(#g)"/>
<circle cx="400" cy="62" r="26" fill="#fff3bf"/>
<circle cx="400" cy="62" r="19" fill="#ffe066"/>
<g fill="#fff" opacity=".92">
<ellipse cx="90" cy="70" rx="34" ry="12"/><ellipse cx="112" cy="62" rx="22" ry="13"/><ellipse cx="72" cy="64" rx="16" ry="10"/>
<ellipse cx="270" cy="108" rx="28" ry="9"/><ellipse cx="288" cy="101" rx="17" ry="10"/>
</g>
<path d="M0 250C50 205 95 200 140 225s80 10 130-25 110-20 150 15 45 35 60 35V360H0z" fill="#a5d8ff"/>
<path d="M0 285c40-30 80-38 120-22s70 18 110-4 90-25 130 0 80 26 120 26V360H0z" fill="#8ce99a"/>
<path d="M0 312c50-16 90-14 140-2s100 8 160-4 120-4 180 6V360H0z" fill="#69db7c"/>
</svg>`;

const art = {
  frog: FROG,
  star: STAR,
  grass: GRASS,
  lava: LAVA,
  sky: SKY,
  ...PLATFORMER_ART,
  ...RHYTHM_ART,
  ...STAR_RUSH_ART,
};
export type ArtName = keyof typeof art;

const idOf = (name: ArtName) => `platformer-${name}`;
// "frogRun1" is "Frog Run 1.svg".
const nameOf = (name: ArtName) =>
  `${name.replace(/([a-z])([A-Z0-9])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase())}.svg`;

// Drawn on small canvases; scaled up so the Sprite Editor opens them at a size where a stroke
// width of 2 is thin. The game sizes Sprites by their size prop, so it looks the same there.
const EDIT_SIZE = 128;

export function enlarged(svg: string) {
  const box = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg);
  if (!box) return svg;
  const w = Number(box[1]);
  const h = Number(box[2]);
  const scale = Math.ceil(EDIT_SIZE / Math.max(w, h));
  if (scale <= 1) return svg;
  const open = svg.indexOf(">") + 1;
  const close = svg.lastIndexOf("</svg>");
  return (
    svg.slice(0, open).replace(box[0], `viewBox="0 0 ${w * scale} ${h * scale}"`) +
    `<g transform="scale(${scale})">${svg.slice(open, close)}</g></svg>`
  );
}

const blobs = new Map<ArtName, Blob>();
const byId = new Map<string, Blob>();
for (const [name, svg] of Object.entries(art) as [ArtName, string][]) {
  const blob = new Blob([enlarged(svg)], { type: "image/svg+xml" });
  blobs.set(name, blob);
  byId.set(idOf(name), blob);
}

/** A template picture's bytes by asset id. */
export const bundledArt = (id: string) => byId.get(id);
export const artIds = () => [...byId.keys()];

/** What a Sprite's or Shape2D's image is set to, to show this picture. */
export const artRef = (name: ArtName) => `asset:${idOf(name)}`;

/** The pictures as the project's assets, kept in `folder`: all of them, or just `names`. */
export function artAssets(folder: string, names = Object.keys(art) as ArtName[]): Asset[] {
  return names.map((name) => ({
    id: idOf(name),
    name: nameOf(name),
    type: "image/svg+xml",
    size: blobs.get(name)!.size,
    folder,
  }));
}
