import { Sidebar, SidebarContent, SidebarProvider } from "@sprocket/ui/chrome/sidebar";
import { projectSceneWord } from "../../../project/appProject.ts";
import { editedScene, useStudio } from "../../../project/store.ts";
import { Outline } from "../../sidebar/Outline.tsx";
import { FilesActions, FilesTree } from "./FilesTree.tsx";
import { filesDefaultHidden } from "../../sidebar/filesSection.ts";
import { SideSections } from "../../sidebar/SideSections.tsx";
import { Timeline } from "../../sidebar/Timeline.tsx";
import { SceneActions, SceneHeaderMenu } from "./SceneActions.tsx";
import { SceneTree } from "./SceneTree.tsx";

export function ScenePanel() {
  const hasScenes = useStudio((s) => !!editedScene(s));
  const projectName = useStudio((s) => s.project.name);
  const defaultHidden = useStudio((s) => filesDefaultHidden(s.project.type));
  const name = useStudio((s) => editedScene(s)?.name);
  const word = useStudio((s) => projectSceneWord(s.project, { capital: true }));
  const title = hasScenes && name ? name : word;

  return (
    <SideViewFrame>
      <SideSections
        id="explorer"
        sections={[
          {
            id: "files",
            title: projectName,
            action: <FilesActions />,
            menuTitle: "Project Files",
            defaultHidden,
            perProject: true,
            defaultSize: "30%",
            children: <FilesTree />,
          },
          {
            id: "scene",
            title,
            action: hasScenes ? <SceneActions /> : undefined,
            menu: hasScenes ? <SceneHeaderMenu /> : undefined,
            children: <SceneTree />,
          },
          {
            id: "outline",
            title: "Outline",
            defaultOpen: false,
            minSize: 180,
            defaultSize: "40%",
            children: <Outline />,
          },
          {
            id: "timeline",
            title: "Timeline",
            defaultOpen: false,
            minSize: 200,
            children: <Timeline />,
          },
        ]}
      />
    </SideViewFrame>
  );
}

export function SideViewFrame({ children }: { children: React.ReactNode }) {
  return (
    <SidebarProvider className="h-full min-h-0" style={{ "--sidebar-width": "100%" }}>
      <Sidebar collapsible="none" className="size-full bg-transparent">
        <SidebarContent className="gap-0">{children}</SidebarContent>
      </Sidebar>
    </SidebarProvider>
  );
}
