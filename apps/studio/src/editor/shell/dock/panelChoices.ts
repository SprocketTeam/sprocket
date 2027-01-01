import { activeWorkspace } from "../workspaces.ts";
import { choicesAt, choose, showsBy, type Choice } from "./choices.ts";
import { isBarView, state } from "./state.ts";
import { layoutKey } from "./views.ts";

// A saved workspace keeps its whole layout itself, so what's open there says nothing about the project.
const choicesKey = () => (activeWorkspace() ? null : layoutKey("choices"));

/** Remembers that the person opened or closed a panel; anything else that opens one doesn't call this. */
export function choosePanel(id: string, choice: Choice) {
  const key = choicesKey();
  if (key && isBarView(id) && !state.filling) choose(key, id, choice);
}

export function panelChoice(id: string): Choice | undefined {
  const key = choicesKey();
  return key ? choicesAt(key)[id] : undefined;
}

export function panelShows(id: string, byDefault: boolean) {
  const key = choicesKey();
  return key ? showsBy(choicesAt(key), id, byDefault) : byDefault;
}
