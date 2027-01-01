import type { SignInData } from "#lib/server/signInLoad.ts";
import type { ConfirmWays } from "#lib/server/signInMethods.ts";
import type { AgeVerdict } from "../client.ts";

export type Step =
  | "email"
  | "password"
  | "code"
  | "backupCode"
  | "forgot"
  | "signUp"
  | "age"
  | "tooYoung"
  | "child"
  | "confirm";

/** What someone typed, kept while they go back and forth. */
export interface Fields {
  /** Or a username, for an account that signs in with it. */
  email: string;
  password: string;
  name: string;
  username: string;
  month: string;
  year: string;
  code: string;
  trustDevice: boolean;
}

/** What `SignIn` shares with each step. */
export interface Flow {
  data: SignInData;
  fields: Fields;
  set: (change: Partial<Fields>) => void;
  age: AgeVerdict | null;
  busy: boolean;
  problem: string | undefined;
  go: (step: Step) => void;
  /** Runs a step's work, and shows the problem it gives back. */
  run: (task: () => Promise<string | void>) => Promise<void>;
  /** They're signed in. */
  done: () => void;
}

export const ageStep = (age: AgeVerdict | null, childAccounts: boolean): Step =>
  !age ? "age" : age !== "under" ? "signUp" : childAccounts ? "child" : "tooYoung";

const otherWays = (ways: ConfirmWays) =>
  ways.passkeys || ways.organization || ways.providers.length > 0;
export const onlyPassword = (ways: ConfirmWays) => ways.password && !otherWays(ways);
export const noWay = (ways: ConfirmWays) => !ways.password && !otherWays(ways);

export const validEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
