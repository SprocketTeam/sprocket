// The Platformer's animated characters and scenery, drawn as SVG. Each animation frame is its own
// picture, so a Sprite's Animation lists them in order.

const svg = (w: number, h: number, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}">${body}</svg>`;

interface FrogPose {
  /** Moves the body down, for breathing and landing. */
  bob?: number;
  /** Where the back and front feet sit across, and how high they're lifted. */
  back?: [x: number, lift: number];
  front?: [x: number, lift: number];
  /** Stretches the body up (positive) or squashes it (negative). */
  stretch?: number;
  eyes?: "open" | "shut" | "hurt";
}

function frog({ bob = 0, back = [6, 0], front = [22, 0], stretch = 0, eyes = "open" }: FrogPose) {
  const sy = 1 + stretch;
  const sx = 1 - stretch * 0.6;
  const eye = (cx: number) =>
    eyes === "open"
      ? `<circle cx="${cx}" cy="10" r="3.4" fill="#fff"/><circle cx="${cx + 1.2}" cy="10.3" r="1.8" fill="#212529"/><circle cx="${cx + 1.8}" cy="9.6" r=".6" fill="#fff"/>`
      : eyes === "shut"
        ? `<path d="M${cx - 2.6} 10.4q2.6 2 5.2 0" stroke="#1b5e20" stroke-width="1.3" fill="none" stroke-linecap="round"/>`
        : `<path d="M${cx - 2} 8.2l4 4M${cx + 2} 8.2l-4 4" stroke="#212529" stroke-width="1.4" stroke-linecap="round"/>`;
  const foot = ([x, lift]: [number, number]) =>
    `<ellipse cx="${x + 2.5}" cy="${28.3 - lift}" rx="4.2" ry="1.9" fill="#2b8a3e"/>`;
  const shadow = `<ellipse cx="16" cy="30.2" rx="${11 - Math.max(back[1], front[1]) * 0.6}" ry="1.6" fill="#000" opacity=".18"/>`;
  const body = `<g transform="translate(16 29) scale(${sx} ${sy}) translate(-16 ${-29 + bob})">
<path d="M3.5 20.5C3.5 13.5 9 10 16 10s12.5 3.5 12.5 10.5c0 5-5.5 8-12.5 8s-12.5-3-12.5-8z" fill="${eyes === "hurt" ? "#69db7c" : "#40c057"}"/>
<path d="M9.5 22.5c0-2.3 3.4-3.5 7.5-3.5s8.5 1.2 8.5 3.5-3.6 4.5-8 4.5-8-2.2-8-4.5z" fill="#d3f9d8"/>
<circle cx="12.5" cy="10.5" r="5" fill="#40c057"/><circle cx="22" cy="10.5" r="5" fill="#40c057"/>
${eye(12.8)}${eye(22.3)}
<path d="${eyes === "hurt" ? "M18.5 18.2q3.5-2 7 0" : "M17.5 17.2q4.5 2.6 8.5-.8"}" stroke="#1b5e20" stroke-width="1.3" fill="none" stroke-linecap="round"/>
<circle cx="26" cy="15.2" r="1.3" fill="#ff8787" opacity=".75"/>
</g>`;
  return svg(32, 32, shadow + foot(back) + body + foot(front));
}

// Closed eyelids over the open-eyed frog's eyes (at rest, no bob), transparent everywhere else.
const FROG_LIDS = svg(
  32,
  32,
  [12.8, 22.3]
    .map(
      (cx) =>
        `<circle cx="${cx}" cy="10" r="3.7" fill="#40c057"/><path d="M${cx - 2.6} 10.4q2.6 2 5.2 0" stroke="#1b5e20" stroke-width="1.3" fill="none" stroke-linecap="round"/>`,
    )
    .join(""),
);

function star(squeeze: number, back = false) {
  const outer =
    "16.0,2.8 19.6,11.8 29.3,12.5 21.9,18.7 24.2,28.1 16.0,23.0 7.8,28.1 10.1,18.7 2.7,12.5 12.4,11.8";
  const inner =
    "16.0,7.8 18.4,13.6 24.6,14.0 19.8,18.0 21.3,24.1 16.0,20.8 10.7,24.1 12.2,18.0 7.4,14.0 13.6,13.6";
  return svg(
    32,
    32,
    `<g transform="translate(16 0) scale(${squeeze} 1) translate(-16 0)">
<polygon points="${outer}" fill="${back ? "#f59f00" : "#fcc419"}" stroke="#e67700" stroke-width="1.6" stroke-linejoin="round"/>
<polygon points="${inner}" fill="${back ? "#fcc419" : "#ffe066"}"/>
${back ? "" : '<circle cx="13.5" cy="14.5" r="1.1" fill="#fff" opacity=".9"/>'}
</g>`,
  );
}

function slime(squish: number) {
  const h = 14 - squish * 3;
  const w = 13 + squish * 2;
  return svg(
    32,
    32,
    `<ellipse cx="16" cy="30" rx="${w - 1}" ry="1.6" fill="#000" opacity=".18"/>
<path d="M${16 - w} 29c0-${h} ${w * 0.4}-${h + 4} ${w}-${h + 4}s${w} 4 ${w} ${h + 4}z" fill="#9775fa"/>
<path d="M${16 - w * 0.6} ${27 - h * 0.6}c1-3 3-4 5-4" stroke="#e5dbff" stroke-width="2" fill="none" stroke-linecap="round"/>
<circle cx="12" cy="${25 - h * 0.45}" r="2.6" fill="#fff"/><circle cx="20" cy="${25 - h * 0.45}" r="2.6" fill="#fff"/>
<circle cx="11.2" cy="${25.4 - h * 0.45}" r="1.4" fill="#212529"/><circle cx="19.2" cy="${25.4 - h * 0.45}" r="1.4" fill="#212529"/>
<path d="M10 ${21.5 - h * 0.45}l4 1.6M22 ${21.5 - h * 0.45}l-4 1.6" stroke="#5f3dc4" stroke-width="1.4" stroke-linecap="round"/>`,
  );
}

// The boss: a crowned lava toad, 64 by 64.
function boss(pose: "idle" | "squash" | "jump" | "hurt") {
  const squash = pose === "squash" ? 0.12 : pose === "jump" ? -0.14 : 0;
  const skin = pose === "hurt" ? "#fff5f5" : "#e8590c";
  const belly = pose === "hurt" ? "#ffffff" : "#ffc078";
  const sy = 1 - squash;
  const sx = 1 + squash * 0.8;
  return svg(
    64,
    64,
    `<ellipse cx="32" cy="61" rx="${pose === "jump" ? 18 : 26}" ry="2.6" fill="#000" opacity=".22"/>
<g transform="translate(32 60) scale(${sx} ${sy}) translate(-32 -60)">
<path d="M5 44C5 28 17 20 32 20s27 8 27 24c0 10-12 16-27 16S5 54 5 44z" fill="${skin}" stroke="#a61e4d" stroke-width="2"/>
<path d="M16 47c0-5 7-8 16-8s16 3 16 8-7 9-16 9-16-4-16-9z" fill="${belly}"/>
<circle cx="21" cy="22" r="9" fill="${skin}" stroke="#a61e4d" stroke-width="2"/>
<circle cx="43" cy="22" r="9" fill="${skin}" stroke="#a61e4d" stroke-width="2"/>
${
  pose === "hurt"
    ? '<path d="M17 18l8 8M25 18l-8 8M39 18l8 8M47 18l-8 8" stroke="#212529" stroke-width="2.4" stroke-linecap="round"/>'
    : '<circle cx="21" cy="22" r="5.5" fill="#fff"/><circle cx="43" cy="22" r="5.5" fill="#fff"/><circle cx="19.5" cy="23" r="3" fill="#212529"/><circle cx="41.5" cy="23" r="3" fill="#212529"/><path d="M14 13l10 4M50 13l-10 4" stroke="#212529" stroke-width="2.6" stroke-linecap="round"/>'
}
<path d="M22 36q10 6 20 0" stroke="#a61e4d" stroke-width="2.4" fill="none" stroke-linecap="round"/>
<path d="M22 13l3-9 4 6 3-8 3 8 4-6 3 9z" fill="#fcc419" stroke="#e67700" stroke-width="1.5" stroke-linejoin="round"/>
<circle cx="32" cy="9" r="1.6" fill="#e03131"/>
</g>`,
  );
}

const SUN = svg(
  64,
  64,
  `<g stroke="#ffd43b" stroke-width="3" stroke-linecap="round" opacity=".85">
${Array.from({ length: 12 }, (_, i) => {
  const a = (i * Math.PI) / 6;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  return `<line x1="${(32 + c * 22).toFixed(1)}" y1="${(32 + s * 22).toFixed(1)}" x2="${(32 + c * 29).toFixed(1)}" y2="${(32 + s * 29).toFixed(1)}"/>`;
}).join("")}
</g>
<circle cx="32" cy="32" r="18" fill="#fff3bf"/><circle cx="32" cy="32" r="14" fill="#ffe066"/>`,
);

// One screen of sky with clouds and no sun: it stays put while the world scrolls.
const CLEAR_SKY = svg(
  480,
  360,
  `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4dabf7"/><stop offset=".8" stop-color="#d0ebff"/></linearGradient></defs>
<rect width="480" height="360" fill="url(#g)"/>
<g fill="#fff" opacity=".92">
<ellipse cx="90" cy="70" rx="34" ry="12"/><ellipse cx="112" cy="62" rx="22" ry="13"/><ellipse cx="72" cy="64" rx="16" ry="10"/>
<ellipse cx="270" cy="108" rx="28" ry="9"/><ellipse cx="288" cy="101" rx="17" ry="10"/>
</g>`,
);

// Nearer clouds, 480 by 100 and seamless across, to drift in front of the sky's own.
const CLOUDS = svg(
  480,
  100,
  `<g fill="#fff">
<ellipse cx="190" cy="44" rx="40" ry="13"/><ellipse cx="214" cy="35" rx="24" ry="15"/><ellipse cx="170" cy="37" rx="18" ry="11"/>
<ellipse cx="410" cy="66" rx="30" ry="10"/><ellipse cx="428" cy="58" rx="18" ry="11"/><ellipse cx="394" cy="61" rx="13" ry="8"/>
</g>`,
);

// Hills, 480 by 160 and seamless across, to drift behind the level.
const HILLS = svg(
  480,
  160,
  `<path d="M0 50C50 5 95 0 140 25s80 10 130-25 110-20 150 15 45 35 60 35V160H0z" fill="#a5d8ff"/>
<path d="M0 85c40-30 80-38 120-22s70 18 110-4 90-25 130 0 80 26 120 26V160H0z" fill="#8ce99a"/>
<path d="M0 112c50-16 90-14 140-2s100 8 160-4 120-4 180 6V160H0z" fill="#69db7c"/>`,
);

// Rays turning behind the title as it's revealed.
const BURST = svg(
  480,
  480,
  `${Array.from({ length: 16 }, (_, i) => {
    const a0 = (i * Math.PI) / 8;
    const a1 = a0 + Math.PI / 16;
    const p = (a: number) =>
      `${(240 + Math.cos(a) * 340).toFixed(1)} ${(240 + Math.sin(a) * 340).toFixed(1)}`;
    return `<path d="M240 240L${p(a0)}L${p(a1)}z" fill="${i % 2 ? "#ffd43b" : "#ff922b"}" opacity=".55"/>`;
  }).join("")}
<circle cx="240" cy="240" r="70" fill="#fff3bf" opacity=".6"/>`,
);

const DUSK_SKY = svg(
  480,
  360,
  `<defs><linearGradient id="d" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1c1340"/><stop offset=".7" stop-color="#5f3dc4"/><stop offset="1" stop-color="#e8590c"/></linearGradient></defs>
<rect width="480" height="360" fill="url(#d)"/>
<g fill="#fff">${[
    [40, 40],
    [120, 80],
    [200, 30],
    [310, 60],
    [400, 35],
    [450, 100],
    [80, 130],
    [260, 120],
  ]
    .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.4" opacity=".8"/>`)
    .join("")}</g>`,
);

export const PLATFORMER_ART = {
  frogIdle1: frog({}),
  frogIdle2: frog({ bob: 0.5, stretch: -0.02 }),
  frogIdle3: frog({ bob: 0.9, stretch: -0.04 }),
  frogLids: FROG_LIDS,
  frogRun1: frog({ back: [3, 1.5], front: [24, 0] }),
  frogRun2: frog({ back: [5, 0.5], front: [22, 0], bob: 0.5 }),
  frogRun3: frog({ back: [7, 0], front: [20, 0.5], bob: 0.2 }),
  frogRun4: frog({ back: [8, 0], front: [19, 1.5] }),
  frogRun5: frog({ back: [7, 0.5], front: [20, 0], bob: 0.5 }),
  frogRun6: frog({ back: [5, 0], front: [22, 0], bob: 0.2 }),
  frogJump: frog({ back: [5, -1], front: [23, -1], stretch: 0.12 }),
  frogJump2: frog({ back: [6, 0.5], front: [22, 0.5], stretch: 0.06 }),
  frogFall: frog({ back: [7, 3], front: [19, 3], stretch: -0.06 }),
  frogFall2: frog({ back: [8, 4], front: [18, 4], stretch: -0.1 }),
  frogHurt: frog({ eyes: "hurt", stretch: -0.08 }),
  star1: star(1),
  star2: star(0.65),
  star3: star(0.2, true),
  star4: star(0.65, true),
  slime1: slime(0),
  slime2: slime(1),
  bossIdle: boss("idle"),
  bossSquash: boss("squash"),
  bossJump: boss("jump"),
  bossHurt: boss("hurt"),
  sun: SUN,
  clearSky: CLEAR_SKY,
  clouds: CLOUDS,
  hills: HILLS,
  burst: BURST,
  duskSky: DUSK_SKY,
};
