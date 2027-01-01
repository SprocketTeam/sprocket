import { commandAllowed } from "@sprocket/lang";
import { git, gitState } from "../../../project/git/session.ts";
import {
  currentWorkspace,
  useCurrentWorkspace,
  type CurrentWorkspace,
} from "../../shell/workspaces.ts";

/** Whether people pick what goes in a commit. Basic leaves it out, with its commands. */
const picks = ({ features }: CurrentWorkspace) => commandAllowed(features, "git.stageAll");

export const useStaging = () => picks(useCurrentWorkspace());

/** Without staging, everything goes in, also when only some of it was staged before. */
export async function commitChanges(message: string) {
  const left = gitState.get().changes.filter((c) => c.unstaged);
  if (!picks(currentWorkspace()) && left.length) await git.stage(left.map((c) => c.path));
  return git.commit(message);
}
