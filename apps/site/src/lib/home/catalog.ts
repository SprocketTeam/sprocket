import type { SceneName } from "./art.ts";

export type TemplateKind = "game" | "app";

export interface Template {
  /** The studio's id for it; none means it isn't made yet. */
  id?: string;
  /** A drawing. One with none shows its cover, `static/covers/<id>.jpg`. */
  art?: SceneName;
  name: string;
  kind: TemplateKind;
  summary: string;
  multiplayer?: true;
}

// The ones with an id are in the studio's templateList.ts.
export const TEMPLATES: Template[] = [
  {
    id: "star-rush",
    name: "Multiplayer Game",
    kind: "game",
    summary: "Up to 8 players join with a room code. A lobby, timed rounds, and a live scoreboard.",
    multiplayer: true,
  },
  {
    id: "platformer",
    name: "Platformer",
    kind: "game",
    summary: "Six levels and a boss, with a menu, options, and a pause menu.",
  },
  {
    id: "rhythm",
    name: "Rhythm Game",
    kind: "game",
    summary: "Hit notes in four lanes in time with the music. Song menu and results.",
  },
  {
    id: "space-shooter",
    name: "Space Shooter",
    kind: "game",
    summary: "Waves that get harder, with a menu, options, and a saved best score.",
  },
  {
    id: "simple-platformer",
    name: "Simple Platformer",
    kind: "game",
    summary: "One level with coins, enemies, and a flag to reach.",
  },
  {
    id: "brick-breaker",
    name: "Brick Breaker",
    kind: "game",
    summary: "A paddle, a ball, rows of bricks, and three lives. One scene.",
  },
  {
    id: "tasks",
    name: "Tasks",
    kind: "app",
    summary: "A to-do app with lists, filters, stats, and undo.",
  },
  {
    id: "website",
    name: "Website",
    kind: "app",
    summary: "A café site with a menu and an order form, for phones and computers.",
  },
  {
    id: "quiz",
    name: "Quiz",
    kind: "app",
    summary: "Ten questions, explained answers, and a saved best score.",
  },
  {
    id: "timer",
    name: "Timer",
    kind: "app",
    summary: "A countdown with presets, a progress bar, and a sound at the end.",
  },
  {
    id: "empty-game",
    art: "empty",
    name: "Empty Game",
    kind: "game",
    summary: "One empty scene.",
  },
  {
    id: "empty",
    art: "empty",
    name: "Empty App",
    kind: "app",
    summary: "One empty file, main.ts.",
  },
  {
    art: "adventure",
    name: "Top-Down Adventure",
    kind: "game",
    summary: "A map to walk around, chests, and people to talk to.",
  },
  {
    art: "towers",
    name: "Tower Defense",
    kind: "game",
    summary: "Waves of slimes, a path, and towers to upgrade.",
  },
  {
    art: "puzzle",
    name: "Match Puzzle",
    kind: "game",
    summary: "Swap tiles to line up three of a color.",
  },
  {
    art: "kart",
    name: "Kart Racer",
    kind: "game",
    summary: "Three laps against friends or the computer.",
    multiplayer: true,
  },
  {
    art: "quiz",
    name: "Quiz Night",
    kind: "app",
    summary: "One screen asks and everyone answers from theirs.",
    multiplayer: true,
  },
  {
    art: "shop",
    name: "Shop",
    kind: "app",
    summary: "Products, a cart, and a checkout page.",
  },
  {
    art: "portfolio",
    name: "Portfolio",
    kind: "app",
    summary: "A page about you and what you made.",
  },
];
