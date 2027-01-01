/** Old addresses that still work. */
export const MOVED: Record<string, string> = {
  "/accounts": "/support/sign-in",
  "/accounts/account": "/support/account",
  "/accounts/cloud": "/support/cloud",
  "/accounts/organizations": "/support/organizations",
  "/accounts/people": "/support/people",
  "/accounts/plans": "/support/plans",
  "/extensions/studio-ui": "/extensions/studio-interface",
  "/index": "/get-started",
  "/scenes/templates": "/scenes/prefabs",
  "/studio-tools/devtools": "/development/devtools",
  "/studio-tools/sharing": "/support/sharing",
};

/** Where a page went, also for its Markdown (`.md`). */
export function movedTo(path: string): string | undefined {
  const [, page = "", markdown = ""] = /^(.*?)(\.md)?\/?$/.exec(path) ?? [];
  return Object.hasOwn(MOVED, page) ? `${MOVED[page]}${markdown}` : undefined;
}
