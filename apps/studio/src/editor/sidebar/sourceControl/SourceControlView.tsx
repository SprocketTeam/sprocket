import { RiArrowGoBackLine, RiCheckLine } from "@remixicon/react";
import { useState } from "react";
import { Alert, AlertDescription } from "@sprocket/ui/chrome/alert";
import { Button } from "@sprocket/ui/chrome/button";
import { ToolbarButton } from "@sprocket/ui/chrome/toolbar";
import { Textarea } from "@sprocket/ui/chrome/textarea";
import { rowCount } from "../../../project/git/moves.ts";
import { git } from "../../../project/git/session.ts";
import { SideViewFrame } from "../../panels/hierarchy/ScenePanel.tsx";
import { shortcut } from "../../shell/commands.ts";
import { SideSections } from "../SideSections.tsx";
import { BranchButton, GitMenu } from "./BranchMenu.tsx";
import { ChangeLists } from "./ChangeLists.tsx";
import { CommitList } from "./CommitList.tsx";
import { RemoteBar } from "./GitHub.tsx";
import { quiet } from "./gitActions.ts";
import { commitChanges, useStaging } from "./staging.ts";
import { useGit } from "./sourceControlView.ts";

export function SourceControlView() {
  const state = useGit();
  const [message, setMessage] = useState("");
  const staging = useStaging();
  const staged = staging ? state.changes.filter((c) => c.staged) : [];
  const unstaged = staging ? state.changes.filter((c) => c.unstaged) : state.changes;
  const cantCommit = !state.changes.length
    ? "There's nothing to commit"
    : !message.trim()
      ? "Enter a message first"
      : undefined;
  const canCommit = !cantCommit && !state.busy;

  const commit = () => {
    if (!canCommit) return;
    void commitChanges(message).then(
      () => setMessage(""),
      () => {},
    );
  };

  return (
    <SideViewFrame>
      <div className="grid gap-1.5 px-3 pb-2">
        <div className="flex flex-col gap-0.5">
          <div className="flex items-center gap-1">
            <BranchButton branch={state.branch} head={state.head} />
            <GitMenu />
          </div>
          <RemoteBar state={state} />
        </div>
        <Textarea
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              // Here it commits; it mustn't also reach the studio's Run shortcut.
              e.preventDefault();
              e.stopPropagation();
              commit();
            }
          }}
          placeholder={`Message (${shortcut("Mod+Enter")} to commit${state.branch ? ` on ${state.branch}` : ""})`}
          aria-label="Commit message"
          rows={2}
          className="min-h-0 resize-none text-xs"
        />
        <Button
          disabled={!!state.busy}
          disabledWhy={cantCommit}
          onClick={commit}
          className="w-full"
        >
          <RiCheckLine /> {staged.length ? "Commit Staged" : staging ? "Commit All" : "Commit"}
        </Button>
        {state.error && (
          <Alert variant="destructive" className="py-2 text-xs">
            <AlertDescription>{state.error}</AlertDescription>
          </Alert>
        )}
      </div>
      <SideSections
        id="scm"
        sections={[
          {
            id: "changes",
            title: `Changes${state.changes.length ? ` (${rowCount(state.changes)})` : ""}`,
            action: unstaged.length > 0 && (
              <ToolbarButton
                size="icon-xs"
                variant="ghost"
                tooltip="Discard all changes"
                confirm={{
                  title: "Discard all changes?",
                  description:
                    "Everything goes back to the last commit. You can restore it from Timeline.",
                  action: "Discard",
                }}
                onClick={() => quiet(git.discard(unstaged.map((c) => c.path)))}
              >
                <RiArrowGoBackLine />
              </ToolbarButton>
            ),
            children: (
              <ChangeLists
                ready={state.ready}
                staged={staged}
                unstaged={unstaged}
                stashes={state.stashes}
                staging={staging}
                head={state.head}
              />
            ),
          },
          {
            id: "commits",
            title: "Commits",
            children: <CommitList log={state.log} head={state.head} branch={state.branch} />,
          },
        ]}
      />
    </SideViewFrame>
  );
}
