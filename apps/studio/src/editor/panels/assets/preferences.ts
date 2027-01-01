export type View = "list" | "grid";
export const VIEW_KEY = "sprocket:assets-view";

export function savedView(): View {
  try {
    return localStorage.getItem(VIEW_KEY) === "list" ? "list" : "grid";
  } catch {
    return "grid";
  }
}

/** Name: folders, then everything by name; Kind: Scenes, Scripts, Images and Sounds groups. */
export type Sort = "name" | "kind";
export const SORT_KEY = "sprocket:assets-sort";

export function savedSort(): Sort {
  try {
    return localStorage.getItem(SORT_KEY) === "kind" ? "kind" : "name";
  } catch {
    return "name";
  }
}

export const remember = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {}
};
