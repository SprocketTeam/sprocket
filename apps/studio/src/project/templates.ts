import type { Project, ProjectType } from "./model.ts";
import { quiz } from "./apps/quiz.ts";
import { tasks } from "./apps/tasks.ts";
import { website } from "./apps/website.ts";
import { timerApp } from "./apps/timer.ts";
import { brickBreaker } from "./games/brickBreaker.ts";
import { simplePlatformer } from "./games/simplePlatformer.ts";
import { multiplayer } from "./games/multiplayer.ts";
import { spaceShooter } from "./games/spaceShooter.ts";
import { rhythm } from "./games/rhythm.ts";
import { platformer } from "./games/platformer.ts";
import { LOCAL_TEMPLATES, TEMPLATE_INFO } from "./templateList.ts";

export interface Template {
  id: string;
  type: ProjectType;
  name: string;
  description: string;
  make: () => Project;
}

const MAKERS: Record<string, () => Project> = {
  ...LOCAL_TEMPLATES,
  timer: timerApp,
  quiz: quiz,
  website: website,
  tasks: tasks,
  "brick-breaker": brickBreaker,
  "simple-platformer": simplePlatformer,
  "space-shooter": spaceShooter,
  platformer: platformer,
  rhythm: rhythm,
  "star-rush": multiplayer,
};

// `scripts/templates/pack.ts` makes `.sprocket` files of these; tests build them directly.
export const TEMPLATES: Template[] = TEMPLATE_INFO.map((info) => ({
  ...info,
  make: MAKERS[info.id]!,
}));

export function findTemplate(id: string | undefined): Template {
  const found = TEMPLATES.find((t) => t.id === id) ?? TEMPLATES[0]!;
  return { ...found, make: () => ({ ...found.make(), type: found.type }) };
}
