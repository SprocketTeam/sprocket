export const MAX_PLACES = 50;

/** Where you were: the scene you were editing and the editor tab in front. */
export interface Place {
  scene: string;
  tab: string | null;
}

export interface Trail {
  places: Place[];
  /** The current place's index. */
  at: number;
}

export const EMPTY_TRAIL: Trail = { places: [], at: -1 };

export const samePlace = (a: Place | undefined, b: Place) =>
  !!a && a.scene === b.scene && a.tab === b.tab;

/** Goes somewhere new, dropping the places ahead; `merge` replaces the current place instead. */
export function visit(trail: Trail, place: Place, merge = false, max = MAX_PLACES): Trail {
  if (samePlace(trail.places[trail.at], place)) return trail;
  const kept = trail.places.slice(0, merge && trail.at >= 0 ? trail.at : trail.at + 1);
  const places = [...kept, place].slice(-max);
  return { places, at: places.length - 1 };
}

/** The nearest place `by` steps away that can still be reached, or null. */
export function step(trail: Trail, by: 1 | -1, reachable: (place: Place) => boolean) {
  for (let at = trail.at + by; at >= 0 && at < trail.places.length; at += by)
    if (reachable(trail.places[at]!)) return at;
  return null;
}
