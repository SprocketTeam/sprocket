import { useEffect, useState } from "react";
import { Loading } from "./Loading.tsx";
import { load } from "./loading.ts";
import { isPrepared, prepareProject, projectDrawn, projectShown } from "./project/prepare.ts";
import { useStudio } from "./project/store.ts";
import { Studio } from "./studio.tsx";

type Step = "loading" | "drawing" | "shown";

/** The studio, behind the loading screen until the open project is loaded and drawn. */
export function StudioScreen() {
  const workspace = useStudio((s) => s.workspace);
  const [at, setAt] = useState<{ workspace: string; step: Step }>(() => ({
    workspace,
    step: isPrepared(workspace) ? "drawing" : "loading",
  }));
  // Another project is loading from the first render that has it.
  const step = at.workspace === workspace ? at.step : "loading";

  useEffect(() => {
    let live = true;
    const show = async () => {
      if (!isPrepared(workspace)) await load([["Loading project", prepareProject]]);
      if (!live) return;
      setAt({ workspace, step: "drawing" });
      await projectDrawn();
      if (!live) return;
      setAt({ workspace, step: "shown" });
      projectShown(workspace);
    };
    void show();
    return () => {
      live = false;
    };
  }, [workspace]);

  return (
    <>
      {/* Each project gets a fresh editor, so no tab or panel carries over from the last one. */}
      {step !== "loading" && <Studio key={workspace} />}
      {step !== "shown" && (
        <div data-loading-project className="fixed inset-0 z-[2147483000]">
          <Loading />
        </div>
      )}
    </>
  );
}
