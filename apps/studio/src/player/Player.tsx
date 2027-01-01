import { useEffect } from "react";
import { pageBackground, useShownScene } from "../editor/scene/gameScene.ts";
import { QuestionDialog } from "../editor/scene/QuestionDialog.tsx";
import { ScreenView } from "../editor/scene/screen/ScreenView.tsx";
import { appSurface } from "../editor/shell/surfaces.ts";
import { appDetails } from "../project/appDetails.ts";
import { mainFile, sceneKind } from "../project/model.ts";
import { useStudio } from "../project/store.ts";
import { LOADING_ID } from "./data.ts";
import { PageFullscreen } from "./Fullscreen.tsx";
import { LinkNotice } from "./LinkNotice.tsx";
import { runReady } from "./runReady.ts";

// A sandbox has no scene, so the page is its Output: what the main file prints.
function Console() {
  const output = useStudio((s) => s.output);
  return (
    <div
      ref={appSurface}
      tabIndex={-1}
      className="min-h-svh bg-zinc-950 p-4 font-mono text-[13px] text-zinc-100 outline-none"
    >
      {output.map((line) => (
        <p
          key={line.id}
          className={
            line.kind === "error"
              ? "whitespace-pre-wrap text-red-400"
              : line.kind === "info"
                ? "whitespace-pre-wrap text-zinc-400"
                : "whitespace-pre-wrap"
          }
        >
          {line.text}
          {line.count > 1 && <span className="ml-2 text-zinc-500">×{line.count}</span>}
        </p>
      ))}
      <QuestionDialog />
    </div>
  );
}

export function Player() {
  useEffect(() => {
    void runReady().finally(() => document.getElementById(LOADING_ID)?.remove());
  }, []);
  const project = useStudio((s) => s.project);
  return (
    <>
      <Screen />
      <PageFullscreen details={appDetails(project)} />
      <LinkNotice />
    </>
  );
}

export function Screen() {
  // A file that goes to a scene hands the page over to it.
  const sandbox = useStudio((s) => (s.running ? !s.playingScene : !!mainFile(s.project)));
  return sandbox ? <Console /> : <ScenePlayer />;
}

function ScenePlayer() {
  const scene = useShownScene();
  const game = sceneKind(scene) === "2d";
  return (
    <div
      ref={appSurface}
      tabIndex={-1}
      className={
        game
          ? "fixed inset-0 outline-none"
          : "flex flex-col *:flex-auto min-h-svh scheme-light text-[15px] text-zinc-900 outline-none"
      }
      style={game ? undefined : { background: pageBackground(scene) }}
    >
      {scene && <ScreenView scene={scene} screen={{ report: false }} />}
      <QuestionDialog />
    </div>
  );
}
