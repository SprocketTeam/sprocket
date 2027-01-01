import type { IDockviewPanelProps } from "dockview-react";
import { Activity, useState, type ReactNode } from "react";
import { cn } from "@sprocket/ui/lib/utils";
import { sceneKind } from "../../project/model.ts";
import { useSetting } from "../../settings.ts";
import { projectSceneWord } from "../../project/appProject.ts";
import { editedScene, useStudio } from "../../project/store.ts";
import { Boundary } from "../../ui/Boundary.tsx";
import { LiveChangesToggle, ShowMenu, ViewToolbar } from "../scene/ViewToolbar.tsx";
import { type Zoom } from "../scene/wheelZoom.ts";
import { ScreenPicker } from "../scene/ScreenPicker.tsx";
import { PageEditor } from "../scene/PageEditor.tsx";
import { Whiteboard } from "../scene/Whiteboard.tsx";
import { LiveGroupBar } from "../scene/LiveGroupBar.tsx";
import { DevicePicker } from "../scene/DevicePicker.tsx";
import { PickChip } from "../scene/PickChip.tsx";
import { usePanelShown } from "../shell/panelShown.ts";
import { HtmlView } from "../scene/HtmlView.tsx";
import { workspaceViews } from "../shell/dock/dock.ts";
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@sprocket/ui/chrome/resizable";

/** Where scenes are edited, like Unity's Scene view; Game only plays them (ADR 0027). */
export function SceneViewPanel({ api, lead }: Partial<IDockviewPanelProps> & { lead?: ReactNode }) {
  const scene = useStudio(editedScene);
  const selectedId = useStudio((s) => s.selectedId);
  // Behind another tab or under the fullscreen runner, the scene stops drawing here.
  const tabShown = usePanelShown(api);
  const runnerOpen = useStudio((s) => s.runnerOpen);
  const shown = tabShown && !runnerOpen;
  const game = sceneKind(scene) === "2d";
  const word = useStudio((s) => projectSceneWord(s.project));
  const title = useStudio((s) => `${projectSceneWord(s.project, { capital: true })} [S]`);
  useStudio((s) => s.owner);
  const sceneTheme = useSetting("appearance.scene");
  const htmlAllowed = !game && workspaceViews().html;
  const [showHtml, setShowHtml] = useState(false);
  const [zooms, setZooms] = useState<Record<string, Zoom>>({});
  const zoom = (scene && zooms[scene.id]) || "fit";
  const scale = typeof zoom === "number" ? zoom : 1;
  const setZoom = (z: Zoom) => scene && setZooms((all) => ({ ...all, [scene.id]: z }));
  const view = (
    <Activity mode={shown ? "visible" : "hidden"}>
      <Boundary name={title} noun={word} crashId="scene:view" resetKeys={[scene?.root]}>
        {scene && game ? (
          <Whiteboard key={scene.id} scene={scene} selectedId={selectedId} />
        ) : scene ? (
          <PageEditor
            key={scene.id}
            scene={scene}
            selectedId={selectedId}
            scale={scale}
            onZoom={setZoom}
            editable={workspaceViews().pageEditing}
          />
        ) : (
          <div className="flex size-full items-center justify-center p-4 text-center text-xs text-muted-fg">
            No {word}
          </div>
        )}
      </Boundary>
    </Activity>
  );
  return (
    <div className="flex size-full flex-col">
      <ViewToolbar
        label={title}
        start={
          <>
            {lead}
            <ScreenPicker />
          </>
        }
        tools={
          <>
            <LiveChangesToggle />
            {game ? <ShowMenu /> : scene && <DevicePicker />}
          </>
        }
        zoom={game ? undefined : zoom}
        scale={scale}
        onZoom={setZoom}
        game={false}
        html={htmlAllowed ? { shown: showHtml, onChange: setShowHtml } : undefined}
      />
      <div
        className={cn(
          "relative min-h-0 flex-1",
          sceneTheme !== "auto" && `theme-${sceneTheme} bg-background text-fg`,
        )}
      >
        <PickChip />
        <LiveGroupBar />
        {htmlAllowed && showHtml ? (
          <ResizablePanelGroup orientation="horizontal" className="size-full">
            <ResizablePanel id="page" minSize="25%">
              {view}
            </ResizablePanel>
            <ResizableHandle withHandle />
            <ResizablePanel id="html" defaultSize="45%" minSize="15%">
              <Boundary name="HTML view" noun="view" resetKeys={[scene?.root]}>
                <HtmlView root={scene?.root ?? null} />
              </Boundary>
            </ResizablePanel>
          </ResizablePanelGroup>
        ) : (
          view
        )}
      </div>
    </div>
  );
}
