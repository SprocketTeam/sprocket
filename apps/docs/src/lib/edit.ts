/** Turn on once CONTRIBUTING.md says that pull requests are open. */
export const EDIT_ON_GITHUB: boolean = false;

const PAGES = "https://github.com/SprocketTeam/Sprocket/edit/main/apps/docs/content/docs";

export const githubEditUrl = (path: string) => `${PAGES}/${encodeURI(path)}`;

/** Where a page's text is, for TanStack Devtools' source inspector. Only in development. */
export const pageSource = (path: string | undefined, line = 1) =>
  import.meta.env.DEV && path ? `/content/docs/${path}:${line}:1` : undefined;

/** Opens a page's file in the editor that runs on this computer. */
export const openInEditor = (path: string) =>
  fetch(`/__tsd/open-source?source=${encodeURIComponent(pageSource(path)!)}`);
