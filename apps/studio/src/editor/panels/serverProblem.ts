/** Why a script can't run on the server, for a disabled control. */
export const serverProblem = (isMain: boolean, attached: boolean) =>
  isMain
    ? "The main file runs in the game."
    : attached
      ? "It's on a node, which the server doesn't have."
      : undefined;
