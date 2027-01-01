import { createRequest } from "../../../extensions/requests.ts";
import { kept } from "../../../hot.ts";

/** What the person did with a panel or section. One without a choice follows its default. */
export type Choice = "opened" | "closed";
export type Choices = Readonly<Record<string, Choice>>;

// Beside the layout and not in it: a closed panel has no place in a layout to say who closed it.
const loaded = kept(import.meta.hot, "choices", () =>
  createRequest<Readonly<Record<string, Choices>>>({}),
);

const NONE: Choices = {};

function read(key: string): Choices {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
    return saved && typeof saved === "object" ? (saved as Choices) : NONE;
  } catch {
    return NONE;
  }
}

const cache = new Map<string, Choices>();

function stored(key: string): Choices {
  let hit = cache.get(key);
  if (!hit) cache.set(key, (hit = read(key)));
  return hit;
}

export const choicesAt = (key: string): Choices => loaded.get()[key] ?? stored(key);

export const useChoices = (key: string): Choices => loaded.useValue()[key] ?? stored(key);

export function choose(key: string, id: string, choice: Choice) {
  const now = choicesAt(key);
  if (now[id] === choice) return;
  const next = { ...now, [id]: choice };
  loaded.set({ ...loaded.get(), [key]: next });
  try {
    localStorage.setItem(key, JSON.stringify(next));
  } catch {
    // The layout is a convenience; losing it is fine.
  }
}

export function forgetChoices(key: string) {
  loaded.set({ ...loaded.get(), [key]: NONE });
  try {
    localStorage.removeItem(key);
  } catch {}
}

/** Whether something shows: what the person chose, else its default. */
export const showsBy = (choices: Choices, id: string, byDefault: boolean) =>
  choices[id] ? choices[id] === "opened" : byDefault;
