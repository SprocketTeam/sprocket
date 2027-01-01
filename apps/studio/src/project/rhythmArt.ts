// The Rhythm game's pictures, drawn as SVG: an arrow per lane, a ring per lane where it lands, two
// characters (Gizmo the robot and Pip) in a pose for each arrow, and a stage.

const LANES = [
  { main: "#ff6b6b", light: "#ffc9c9", dark: "#c92a2a", turn: 180 },
  { main: "#4dabf7", light: "#d0ebff", dark: "#1971c2", turn: 90 },
  { main: "#51cf66", light: "#d3f9d8", dark: "#2b8a3e", turn: -90 },
  { main: "#ffd43b", light: "#fff3bf", dark: "#e67700", turn: 0 },
];

// An arrow pointing right, turned for the other lanes.
const ARROW = "M6 20h20V8l18 16-18 16V28H6z";

const arrow = ({
  main,
  light,
  dark,
  turn,
}: (typeof LANES)[number]) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">
<g transform="rotate(${turn} 24 24)">
<path d="${ARROW}" transform="translate(0 2)" fill="${dark}" stroke="${dark}" stroke-width="3" stroke-linejoin="round"/>
<path d="${ARROW}" fill="${main}" stroke="#fff" stroke-width="2.4" stroke-linejoin="round"/>
<path d="M10 20h14V12.5l10 9" fill="none" stroke="${light}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity=".8"/>
</g>
</svg>`;

const receptor = ({
  main,
  turn,
}: (typeof LANES)[number]) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">
<g transform="rotate(${turn} 24 24)">
<path d="${ARROW}" fill="#0b0b14" fill-opacity=".5" stroke="${main}" stroke-width="3" stroke-linejoin="round"/>
</g>
</svg>`;

type Pose = "idle" | "left" | "down" | "up" | "right" | "miss";

// Where each pose puts the head's shift and the two hands.
const POSES: Record<
  Pose,
  { head: [number, number]; left: [number, number]; right: [number, number] }
> = {
  idle: { head: [0, 0], left: [17, 55], right: [47, 55] },
  left: { head: [-3, 0], left: [4, 36], right: [47, 55] },
  down: { head: [0, 5], left: [21, 59], right: [43, 59] },
  up: { head: [0, -2], left: [12, 10], right: [52, 10] },
  right: { head: [3, 0], left: [17, 55], right: [60, 36] },
  miss: { head: [0, 3], left: [21, 28], right: [43, 28] },
};

interface Look {
  body: string;
  shade: string;
  face: string;
  eye: string;
  extras: (dx: number, dy: number) => string;
}

function singer(look: Look, pose: Pose) {
  const { head, left, right } = POSES[pose];
  const [dx, dy] = head;
  const open = pose !== "idle";
  const eyes =
    pose === "miss"
      ? `<path d="M23 25l5 5m0-5l-5 5M37 25l5 5m0-5l-5 5" stroke="${look.eye}" stroke-width="2" stroke-linecap="round"/>`
      : `<circle cx="${25 + dx}" cy="${27 + dy}" r="3" fill="${look.eye}"/><circle cx="${39 + dx}" cy="${27 + dy}" r="3" fill="${look.eye}"/>`;
  const mouth = open
    ? `<ellipse cx="${32 + dx}" cy="${37 + dy}" rx="${pose === "miss" ? 4 : 5}" ry="${pose === "miss" ? 2 : 4}" fill="#3b1f2b"/>`
    : `<path d="M27 37q5 3 10 0" stroke="#3b1f2b" stroke-width="2" fill="none" stroke-linecap="round"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
<ellipse cx="32" cy="62" rx="16" ry="2" fill="#000" opacity=".25"/>
<path d="M24 46L${left[0]} ${left[1]}M40 46L${right[0]} ${right[1]}" stroke="${look.shade}" stroke-width="6" stroke-linecap="round"/>
<circle cx="${left[0]}" cy="${left[1]}" r="3.6" fill="${look.body}"/><circle cx="${right[0]}" cy="${right[1]}" r="3.6" fill="${look.body}"/>
<rect x="19" y="40" width="26" height="20" rx="9" fill="${look.body}"/>
<rect x="19" y="52" width="26" height="8" rx="4" fill="${look.shade}" opacity=".5"/>
${look.extras(dx, dy)}
<rect x="${16 + dx}" y="${13 + dy}" width="32" height="30" rx="13" fill="${look.face}" stroke="${look.shade}" stroke-width="2"/>
${eyes}
${mouth}
</svg>`;
}

// Gizmo: a square-headed robot with an antenna and a visor.
const GIZMO: Look = {
  body: "#74c0fc",
  shade: "#1971c2",
  face: "#e7f5ff",
  eye: "#1864ab",
  extras: (dx, dy) =>
    `<path d="M${32 + dx} ${13 + dy}V${5 + dy}" stroke="#1971c2" stroke-width="2.4" stroke-linecap="round"/><circle cx="${32 + dx}" cy="${4 + dy}" r="3" fill="#ff6b6b"/><rect x="${13 + dx}" y="${24 + dy}" width="4" height="10" rx="2" fill="#1971c2"/><rect x="${47 + dx}" y="${24 + dy}" width="4" height="10" rx="2" fill="#1971c2"/>`,
};

// Pip: a round-faced singer in headphones, with a tuft of hair.
const PIP: Look = {
  body: "#ffa94d",
  shade: "#d9480f",
  face: "#fff4e6",
  eye: "#5f3dc4",
  extras: (dx, dy) =>
    `<path d="M${26 + dx} ${13 + dy}q6-9 12 0" stroke="#d9480f" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M${16 + dx} ${28 + dy}q0-17 16-17t16 17" stroke="#5f3dc4" stroke-width="3" fill="none"/><rect x="${12 + dx}" y="${24 + dy}" width="7" height="12" rx="3.5" fill="#7950f2"/><rect x="${45 + dx}" y="${24 + dy}" width="7" height="12" rx="3.5" fill="#7950f2"/>`,
};

const STAGE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 360">
<defs>
<linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0b0b1e"/><stop offset=".7" stop-color="#2b1055"/><stop offset="1" stop-color="#4c1d7a"/></linearGradient>
<linearGradient id="beam" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe066" stop-opacity=".35"/><stop offset="1" stop-color="#ffe066" stop-opacity="0"/></linearGradient>
</defs>
<rect width="480" height="360" fill="url(#g)"/>
<path d="M90 0L40 330H170z" fill="url(#beam)"/>
<path d="M390 0L310 330H440z" fill="url(#beam)"/>
<g fill="#fff" opacity=".75">
<circle cx="210" cy="30" r="1.3"/><circle cx="250" cy="70" r="1"/><circle cx="230" cy="120" r="1.2"/><circle cx="270" cy="18" r="1"/>
</g>
<path d="M0 300h480v60H0z" fill="#1a0b33"/>
<path d="M0 300h480" stroke="#be4bdb" stroke-width="3" opacity=".7"/>
<path d="M0 318h480M0 338h480" stroke="#9775fa" stroke-opacity=".3"/>
</svg>`;

const characters = (name: string, look: Look, poses: Pose[]) =>
  Object.fromEntries(
    poses.map((pose) => [
      `rhythm${name}${pose[0]!.toUpperCase()}${pose.slice(1)}`,
      singer(look, pose),
    ]),
  ) as Record<string, string>;

export const RHYTHM_ART = {
  rhythmArrow1: arrow(LANES[0]!),
  rhythmArrow2: arrow(LANES[1]!),
  rhythmArrow3: arrow(LANES[2]!),
  rhythmArrow4: arrow(LANES[3]!),
  rhythmReceptor1: receptor(LANES[0]!),
  rhythmReceptor2: receptor(LANES[1]!),
  rhythmReceptor3: receptor(LANES[2]!),
  rhythmReceptor4: receptor(LANES[3]!),
  rhythmStage: STAGE,
  ...characters("Gizmo", GIZMO, ["idle", "left", "down", "up", "right"]),
  ...characters("Pip", PIP, ["idle", "left", "down", "up", "right", "miss"]),
} as {
  rhythmArrow1: string;
  rhythmArrow2: string;
  rhythmArrow3: string;
  rhythmArrow4: string;
  rhythmReceptor1: string;
  rhythmReceptor2: string;
  rhythmReceptor3: string;
  rhythmReceptor4: string;
  rhythmStage: string;
  rhythmGizmoIdle: string;
  rhythmGizmoLeft: string;
  rhythmGizmoDown: string;
  rhythmGizmoUp: string;
  rhythmGizmoRight: string;
  rhythmPipIdle: string;
  rhythmPipLeft: string;
  rhythmPipDown: string;
  rhythmPipUp: string;
  rhythmPipRight: string;
  rhythmPipMiss: string;
};
