type Spot = [x: number, y: number];

/** Which tiles and background a level has. */
export type Terrain = "Grass" | "Sand" | "Purple" | "Stone";

export interface LevelSpec {
  terrain: Terrain;
  width: number;
  /** Stretches of ground, from x to x; water fills the gaps between them. */
  ground: [from: number, to: number][];
  /** Each platform's middle, and how wide it is. */
  platforms: [x: number, y: number, width: 80 | 120][];
  spikes?: [x: number, width: number][];
  /** Where each slime starts, and how far it walks each way. */
  slimes?: [x: number, range: number][];
  coins: Spot[];
}

/** Where the top of the ground is. */
export const GROUND_TOP = 280;
export const SPAWN: Spot = [70, 250];

const row = (from: number, y: number, count: number): Spot[] =>
  Array.from({ length: count }, (_, i) => [from + i * 40, y]);

// Each level is wider than the screen and harder than the one before; the camera follows.
export const LEVELS: LevelSpec[] = [
  {
    terrain: "Grass",
    width: 1200,
    ground: [
      [0, 480],
      [560, 1200],
    ],
    platforms: [
      [340, 200, 120],
      [860, 200, 120],
    ],
    slimes: [[760, 80]],
    coins: [...row(300, 156, 3), ...row(480, 200, 3), ...row(820, 156, 3), ...row(960, 250, 2)],
  },
  {
    terrain: "Grass",
    width: 1440,
    ground: [
      [0, 320],
      [400, 680],
      [800, 1440],
    ],
    platforms: [
      [540, 200, 80],
      [740, 220, 80],
      [980, 200, 120],
      [1140, 140, 80],
    ],
    slimes: [
      [540, 90],
      [1140, 120],
    ],
    coins: [
      ...row(320, 200, 3),
      ...row(520, 156, 2),
      ...row(720, 176, 2),
      ...row(940, 156, 3),
      ...row(1120, 96, 2),
    ],
  },
  {
    terrain: "Sand",
    width: 1600,
    ground: [
      [0, 280],
      [1320, 1600],
    ],
    platforms: [
      [380, 240, 120],
      [540, 200, 80],
      [680, 160, 80],
      [840, 200, 120],
      [1000, 240, 80],
      [1140, 200, 80],
    ],
    slimes: [[1450, 50]],
    coins: [
      ...row(340, 196, 3),
      ...row(520, 156, 2),
      ...row(660, 116, 2),
      ...row(800, 156, 3),
      ...row(1120, 156, 2),
    ],
  },
  {
    terrain: "Sand",
    width: 1800,
    ground: [
      [0, 240],
      [360, 640],
      [1080, 1320],
      [1560, 1800],
    ],
    platforms: [
      [720, 220, 80],
      [860, 170, 80],
      [1000, 220, 80],
      [1390, 210, 80],
      [1500, 160, 80],
    ],
    spikes: [
      [500, 40],
      [1180, 40],
    ],
    slimes: [[1660, 60]],
    coins: [
      ...row(280, 200, 2),
      ...row(480, 190, 2),
      ...row(700, 176, 2),
      ...row(840, 126, 2),
      ...row(1160, 180, 2),
      ...row(1480, 116, 2),
    ],
  },
  {
    terrain: "Purple",
    width: 1960,
    ground: [
      [0, 200],
      [1760, 1960],
    ],
    platforms: [
      [280, 240, 80],
      [420, 200, 80],
      [560, 160, 80],
      [700, 120, 80],
      [850, 160, 80],
      [990, 200, 80],
      [1140, 240, 120],
      [1290, 200, 80],
      [1420, 160, 80],
      [1560, 200, 80],
      [1690, 240, 80],
    ],
    coins: [
      ...row(400, 156, 2),
      ...row(540, 116, 2),
      ...row(680, 76, 2),
      ...row(970, 156, 2),
      ...row(1100, 196, 3),
      ...row(1400, 116, 2),
      ...row(1540, 156, 2),
    ],
  },
  {
    terrain: "Purple",
    width: 2240,
    ground: [
      [0, 240],
      [360, 760],
      [880, 1160],
      [1280, 1640],
      [2000, 2240],
    ],
    platforms: [
      [440, 200, 80],
      [820, 220, 80],
      [1040, 200, 80],
      [1700, 230, 80],
      [1820, 180, 80],
      [1940, 230, 80],
    ],
    spikes: [
      [580, 80],
      [1400, 80],
    ],
    slimes: [
      [690, 45],
      [1020, 100],
      [1540, 60],
    ],
    coins: [
      ...row(280, 200, 2),
      ...row(420, 156, 2),
      ...row(560, 180, 2),
      ...row(800, 176, 2),
      ...row(1020, 156, 2),
      ...row(1380, 180, 2),
      ...row(1800, 136, 2),
    ],
  },
];

// The boss's level: one screen with two platforms to jump from.
export const BOSS_LEVEL: LevelSpec = {
  terrain: "Stone",
  width: 640,
  ground: [[0, 640]],
  platforms: [
    [110, 180, 80],
    [530, 180, 80],
  ],
  coins: [],
};
