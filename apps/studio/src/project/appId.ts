import type { Project } from "./model.ts";

/** The project's app ID for Sign in with Sprocket. A copy has a new id, so the old app isn't its. */
export const appIdOf = ({ id, signIn }: Project): string | undefined =>
  signIn && signIn.project === id ? signIn.app : undefined;

export const isAppId = (text: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(text);
