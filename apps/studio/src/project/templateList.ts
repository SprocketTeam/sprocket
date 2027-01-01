import {
  defaultsFor,
  emptyProgram,
  PROJECT_SETTINGS,
  type Project,
  type ProjectType,
  SCHEMA,
  createNode,
} from "./model.ts";
import { organize } from "./templateKit.ts";
import { newId } from "../id";

// What the studio shows of each template. Only the empty ones are built here; the rest are
// files from the server (`/api/templates/<id>.sprocket`), so their code, art, and music stay out of the app.

export interface TemplateInfo {
  id: string;
  type: ProjectType;
  name: string;
  description: string;
}

export const TEMPLATE_INFO: TemplateInfo[] = [
  {
    id: "empty",
    type: "app",
    name: "Empty App",
    description:
      "One empty file, main.ts. Run it to see what it prints, and add pages when you need them.",
  },
  {
    id: "timer",
    type: "app",
    name: "Timer",
    description:
      "A countdown timer on one page, with 1, 5, 10, and 25 minute presets, a progress bar, pause and reset, and a sound when time is up.",
  },
  {
    id: "quiz",
    type: "app",
    name: "Quiz",
    description:
      "Ten questions in a new order each time, with a title screen, a progress bar, explained answers, results, and a saved best score.",
  },
  {
    id: "website",
    type: "app",
    name: "Website",
    description:
      "A café site with a home page, a menu, an order page with a total and a form to send, and a layout that fits phones and computers.",
  },
  {
    id: "tasks",
    type: "app",
    name: "Tasks",
    description:
      "A to-do app with lists, priorities, filters, an editor, undo for deletes, stats, settings, and saved tasks.",
  },
  {
    id: "empty-game",
    type: "game",
    name: "Empty Game",
    description:
      "A game with one empty scene. Games are scenes of sprites on a screen of their own size.",
  },
  {
    id: "brick-breaker",
    type: "game",
    name: "Brick Breaker",
    description:
      "One scene with a paddle, a ball, rows of bricks, three lives, a score, and popups for the controls, winning, and losing.",
  },
  {
    id: "simple-platformer",
    type: "game",
    name: "Simple Platformer",
    description:
      "One scrolling level with coins, enemies, spikes, gaps, and platforms, and a flag to reach at the end.",
  },
  {
    id: "space-shooter",
    type: "game",
    name: "Space Shooter",
    description:
      "A game with a menu, options, a pause menu, waves of enemies, power-ups, music, and a saved best score.",
  },
  {
    id: "platformer",
    type: "game",
    name: "Platformer",
    description:
      "A side-scrolling game with a menu, options, a how to play page, a pause menu, six levels, a boss fight, and win and game over screens.",
  },
  {
    id: "rhythm",
    type: "game",
    name: "Rhythm Game",
    description:
      "Hit notes in four lanes in time with the music. It has two songs, a menu, options, a pause menu, combos, and a saved best score for each song.",
  },
  {
    id: "star-rush",
    type: "game",
    name: "Multiplayer Game",
    description:
      "A game for 2 to 8 players who join with a room code, with a menu, options, a lobby, a countdown, live scores, ranked results, and a saved best score.",
  },
];

export const templateInfo = (id: string | undefined) =>
  TEMPLATE_INFO.find((t) => t.id === id) ?? TEMPLATE_INFO[0]!;

/** No scene, just a file that Run starts, like a sandbox on Replit (ADR 0023). */
export function emptyApp(): Project {
  const main = { id: newId(), name: "main", program: emptyProgram(), layout: {} };
  return organize({
    schema: SCHEMA,
    name: "Untitled",
    type: "app",
    scenes: [],
    files: [main],
    main: main.id,
    settings: defaultsFor(PROJECT_SETTINGS),
  });
}

export function emptyGame(): Project {
  return organize({
    schema: SCHEMA,
    name: "Untitled",
    type: "game",
    scenes: [{ id: newId(), name: "Main", root: createNode("Group2D", "Main"), settings: {} }],
    settings: defaultsFor(PROJECT_SETTINGS),
  });
}

/** Built here, so they work offline. */
export const LOCAL_TEMPLATES: Record<string, () => Project> = {
  empty: emptyApp,
  "empty-game": emptyGame,
};
