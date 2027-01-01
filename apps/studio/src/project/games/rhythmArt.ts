import { files } from "../templateAssets.ts";

// Where each file came from is in the private repository, in templates/art/rhythm/SOURCES.md.
export const art = files("rhythm", {
  noteLeft: ["svg", 2557],
  noteDown: ["svg", 2472],
  noteUp: ["svg", 2598],
  noteRight: ["svg", 2480],
  targetLeft: ["svg", 2557],
  targetDown: ["svg", 2472],
  targetUp: ["svg", 2598],
  targetRight: ["svg", 2480],
  popCity: ["mp3", 908112],
  discoChallenge: ["mp3", 960774],
  count: ["mp3", 1087],
  hit: ["mp3", 669],
  miss: ["mp3", 1296],
  select: ["mp3", 878],
});
