export type ExportedAssets = Record<string, string>;

export const PLAYER_DATA_ID = "sprocket-data";
export const LOADING_ID = "sprocket-loading";

/** What an exported page needs for Sign in with Sprocket (ADR 0065). */
export interface ExportedApp {
  /** The app ID its owner made in Account. */
  id: string;
  project: string;
  site: string;
  /** Where the cloud variables are: the studio, or empty for the page's own server (ADR 0068). */
  studio: string;
  /** What to ask people for. Left out, it's their username and cloud variables. */
  scope?: string;
}
