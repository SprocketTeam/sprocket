import {
  RiLayoutColumnLine,
  RiMergeCellsHorizontal,
  RiPencilFill,
  RiPencilLine,
} from "@remixicon/react";
import type { IDockviewPanelProps } from "dockview-react";
import { Activity } from "react";
import { Separator } from "@sprocket/ui/chrome/separator";
import { Toggle } from "@sprocket/ui/chrome/toggle";
import { ToolbarButton } from "@sprocket/ui/chrome/toolbar";
import { useSetting } from "../../settings.ts";
import { previewTitle, projectSceneWord } from "../../project/appProject.ts";
import { useStudio } from "../../project/store.ts";
import { useAltHeld } from "../../ui/altHeld.ts";
import { Hint } from "../../ui/Hint.tsx";
import { switchView, useCombinedViews, viewMode } from "../scene/viewMode.ts";
import { mergeViews, splitViews } from "../shell/dock/dock.ts";
import { PreviewPanel } from "./PreviewPanel.tsx";
import { SceneViewPanel } from "./SceneViewPanel.tsx";

/** App or Game: one view that shows the published screen and edits once a node is picked, unless it's split into two tabs. Both halves stay mounted, so switching doesn't restart what's running. */
export function ViewPanel(props: Partial<IDockviewPanelProps>) {
  const combined = useCombinedViews();
  const always = useSetting("editor.splitViews");
  const mode = viewMode.useValue();
  if (!combined) return <PreviewPanel {...props} lead={!always && <MergeButton />} />;
  const lead = (
    <>
      <EditToggle editing={mode === "edit"} />
      <SplitButton />
      <LeadEnd />
    </>
  );
  return (
    <>
      <Activity mode={mode === "edit" ? "visible" : "hidden"}>
        <SceneViewPanel {...props} lead={lead} />
      </Activity>
      <Activity mode={mode === "play" ? "visible" : "hidden"}>
        <PreviewPanel {...props} lead={lead} picks />
      </Activity>
    </>
  );
}

/** Scene in its own tab: split from the toolbar, it can merge back. */
export function SceneTab(props: Partial<IDockviewPanelProps>) {
  const always = useSetting("editor.splitViews");
  return <SceneViewPanel {...props} lead={!always && <MergeButton />} />;
}

const LeadEnd = () => (
  <Separator orientation="vertical" className="mx-1 h-4 data-vertical:self-center" />
);

/** Editing also starts by picking a node; this keeps it on with nothing picked, or shows the published screen. */
function EditToggle({ editing }: { editing: boolean }) {
  const label = editing ? "Stop Editing" : "Edit";
  return (
    <Hint label={label}>
      <Toggle
        size="sm"
        pressed={editing}
        aria-label="Edit"
        data-mode-button
        className="h-6 min-w-6 px-1"
        onClick={(e) => {
          switchView();
          // This button hides with its view, so a key press moves on to the one now shown.
          if (e.detail === 0) focusModeButton(e.currentTarget.ownerDocument);
        }}
      >
        {editing ? <RiPencilFill /> : <RiPencilLine />}
      </Toggle>
    </Hint>
  );
}

const focusModeButton = (doc: Document) =>
  requestAnimationFrame(() =>
    [...doc.querySelectorAll<HTMLElement>("[data-mode-button]")]
      .find((el) => el.getClientRects().length > 0)
      ?.focus(),
  );

function SplitButton() {
  return (
    <Hint label="Split Into Tabs">
      <ToolbarButton
        variant="ghost"
        size="icon-sm"
        aria-label="Split Into Tabs"
        onClick={splitViews}
      >
        <RiLayoutColumnLine />
      </ToolbarButton>
    </Hint>
  );
}

function MergeButton() {
  const scene = useStudio((s) => projectSceneWord(s.project, { capital: true }));
  const game = useStudio((s) => previewTitle(s.project));
  const label = `Merge Into ${useAltHeld() ? game : scene} tab`;
  return (
    <>
      <Hint label={label}>
        <ToolbarButton
          variant="ghost"
          size="icon-sm"
          aria-label={label}
          onClick={(e) => mergeViews(e.altKey ? "play" : "edit")}
        >
          <RiMergeCellsHorizontal />
        </ToolbarButton>
      </Hint>
      <LeadEnd />
    </>
  );
}
