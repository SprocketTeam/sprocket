import { codeName, NAME, tidyName } from "@sprocket/lang";

export function nameProblem(name: string, taken: string[], what: string): string | undefined {
  const tidy = tidyName(name);
  if (!tidy) return `Enter a ${what} name`;
  if (!NAME.test(tidy)) return "Use letters, digits, spaces and _, and don't start with a digit.";
  if (taken.some((t) => codeName(t) === codeName(tidy))) return `“${tidy}” already exists`;
  return undefined;
}
