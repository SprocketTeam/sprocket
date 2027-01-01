import type { Project } from "./model.ts";

export type IconPaths = Record<string, string>;

// Icons are kept in a project by name. Their outlines come from here: all of them in the studio,
// the ones it asks for in an embed, and the ones the project uses in an exported page.
const paths = new Map<string, string>();
const wanted = new Set<string>();
const listeners = new Set<() => void>();
let source: ((names: string[]) => Promise<IconPaths>) | undefined = import.meta.env.SPROCKET_PLAYER
  ? undefined
  : async () => Object.fromEntries(await allIcons());
let asking = false;

export const ICON_NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export const iconPath = (name: string) => paths.get(name);

export function holdIcons(icons: IconPaths) {
  for (const [name, d] of Object.entries(icons)) paths.set(name, d);
  for (const listener of listeners) listener();
}

export function onIcons(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Every icon by name, for the studio. */
export const allIcons = async () => (await import("./iconSet.ts")).iconSet();

/** The outlines a project needs to show its icons without the rest. */
export async function iconsOf(project: Project): Promise<IconPaths> {
  const names = iconNamesIn(project);
  // Most text isn't an icon's name, but a project without any text like one needs no set at all.
  if (!names.size) return {};
  return Object.fromEntries([...(await allIcons())].filter(([name]) => names.has(name)));
}

/** Where outlines that aren't here yet come from. A page that never sets it only has its own. */
export const setIconSource = (from: typeof source) => (source = from);

/** Asks for an icon that's about to draw; the ones asked for together come together. */
export function wantIcon(name: string) {
  if (!source || !ICON_NAME.test(name) || paths.has(name) || wanted.has(name)) return;
  wanted.add(name);
  if (asking) return;
  asking = true;
  queueMicrotask(() => {
    asking = false;
    const names = [...wanted].filter((n) => !paths.has(n));
    source!(names).then(holdIcons, () => {
      // Offline: the next draw asks again.
      for (const n of names) wanted.delete(n);
    });
  });
}

// What a script's parts say about themselves, some of which are icons' names too.
const NOT_TEXT = new Set(["kind", "type", "id", "op"]);

/** Every text in the project that could be an icon's name, in its nodes, styles, and scripts. */
export function iconNamesIn(project: Project): Set<string> {
  const names = new Set<string>();
  const visit = (value: unknown) => {
    if (typeof value === "string") {
      if (value.length < 40 && ICON_NAME.test(value)) names.add(value);
    } else if (value && typeof value === "object")
      for (const [key, inside] of Object.entries(value)) if (!NOT_TEXT.has(key)) visit(inside);
  };
  visit([project.scenes, project.files, project.bases, project.styles]);
  return names;
}

/** Asks for a project's icons ahead, so one a script shows later is there at once. */
export function wantIconsIn(project: Project) {
  for (const name of iconNamesIn(project)) if (/-(line|fill)$/.test(name)) wantIcon(name);
}
