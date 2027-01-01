/** Puts people in this many groups whose sizes differ by one at most, in the order they're given. */
export function split(people: string[], groups: number): string[][] {
  const made: string[][] = Array.from({ length: groups }, () => []);
  for (const [i, person] of people.entries()) made[i % groups]!.push(person);
  return made;
}

/** In another order, so groups aren't always the same people. */
export function shuffled<T>(list: T[], random = Math.random): T[] {
  const next = [...list];
  for (let i = next.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [next[i], next[j]] = [next[j]!, next[i]!];
  }
  return next;
}
