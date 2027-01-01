import type { Program, SceneInfo } from "@sprocket/lang";

/** A script that runs on the server. `game`: its variables and functions are a class's (ADR 0022). */
export interface ServerFile {
  name: string;
  program: Program;
  game?: boolean;
}

/** What a script on the server sees: itself, and no scene. */
export const serverScene = (name: string, game?: boolean): SceneInfo => ({
  server: true,
  ...(game && { self: name, game: true, singleton: true }),
  nodes: game ? { [name]: { type: "Node", props: {}, signals: {} } } : {},
  scenes: [],
  buses: [],
  prefabs: [],
});
