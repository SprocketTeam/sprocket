import { useEffect } from "react";
import { gitState, watchGit } from "../../../project/git/session.ts";

export function useGit() {
  useEffect(watchGit, []);
  return gitState.useValue();
}
