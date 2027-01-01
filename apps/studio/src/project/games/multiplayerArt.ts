import { files } from "../templateAssets.ts";

// By Kenney, and music by Komiku. SOURCES.md, beside the files, says which is which.
export const art = files("multiplayer", {
  arrowKeys: ["svg", 525],
  bear: ["svg", 8002],
  blueGem: ["svg", 2561],
  bush: ["svg", 3747],
  chick: ["svg", 4320],
  coin: ["mp3", 3178],
  count: ["mp3", 1479],
  end: ["mp3", 7749],
  gem: ["mp3", 4119],
  goldCoin: ["svg", 2891],
  grass: ["svg", 5593],
  hippo: ["svg", 7207],
  music: ["mp3", 768460],
  panda: ["svg", 7682],
  parrot: ["svg", 6852],
  penguin: ["svg", 6177],
  pig: ["svg", 8813],
  rabbit: ["svg", 7228],
  select: ["mp3", 2865],
  tree: ["svg", 7702],
});

export const ANIMALS = [
  "panda",
  "chick",
  "pig",
  "hippo",
  "parrot",
  "rabbit",
  "bear",
  "penguin",
] as const;
