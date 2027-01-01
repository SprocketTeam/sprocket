import type {
  AddPanelPositionOptions,
  DockviewApi,
  DockviewDidDropEvent,
  IDockviewPanel,
  Position,
} from "dockview-react";
import { bridgePopouts, floatBox } from "../windows.ts";
import { showStatusNote } from "../statusNote.ts";
import { AREAS } from "./lookup.ts";
import { dragPickedTabs, gather, takeDragged } from "./pickedTabs.ts";
import { choosePanel } from "./panelChoices.ts";
import type { PanelOptions } from "./tabs.ts";
import { state } from "./state.ts";

const DIRECTION: Record<Position, "above" | "below" | "left" | "right" | "within"> = {
  top: "above",
  bottom: "below",
  left: "left",
  right: "right",
  center: "within",
};

// dockview moves tabs within one dock; a tab from another dock arrives as a drop to re-create here.
export function acceptMoves(api: DockviewApi) {
  api.onUnhandledDragOver((e) => {
    const data = e.getData();
    if (data?.panelId && data.viewId !== api.id) e.accept();
  });
  api.onDidDrop((e: DockviewDidDropEvent) => {
    const data = e.getData();
    if (!data?.panelId || data.viewId === api.id) return;
    const from = AREAS().find((a) => a.id === data.viewId);
    const panel = from?.getPanel(data.panelId);
    if (!from || !panel) return;
    const index = e.panel ? e.group?.panels.indexOf(e.panel) : undefined;
    const position: AddPanelPositionOptions | undefined = e.group
      ? {
          referenceGroup: e.group.id,
          direction: DIRECTION[e.position],
          ...(index !== undefined && index >= 0 && { index }),
        }
      : e.position === "center"
        ? undefined
        : { direction: DIRECTION[e.position] };
    const tabs = takeDragged(panel);
    const moved = transfer(from, panel, api, position && { position });
    if (tabs.length < 2) return;
    const beside = { referenceGroup: moved.group.id, direction: "within" } as const;
    gather(
      moved,
      tabs.map((p) => (p === panel ? moved : transfer(from, p, api, { position: beside }))),
    );
  });
  dragPickedTabs(api);
}

export function transfer(
  from: DockviewApi,
  panel: IDockviewPanel,
  to: DockviewApi,
  place?: Pick<PanelOptions, "position" | "floating">,
) {
  const { id, contentComponent, tabComponent, params, title } = panel.toJSON();
  from.removePanel(panel);
  choosePanel(id, "opened");
  return to.addPanel({
    id,
    component: contentComponent!,
    ...(tabComponent && { tabComponent }),
    ...(params && { params }),
    ...(title && { title }),
    ...place,
  } as PanelOptions);
}

export function watchWindows(api: DockviewApi) {
  bridgePopouts(api);
  api.onDidOpenPopoutWindowFail(() => showStatusNote("Couldn't open a new window"));
}

/** Floats a tab above the editor area; a bar's tab moves there to float. */
export function floatTab(from: DockviewApi, panel: IDockviewPanel) {
  if (!state.dock || from === state.dock) {
    from.addFloatingGroup(panel, floatBox(from));
    // Like closing the last file, floating it leaves an empty editor area; dockview doesn't redraw its watermark on its own.
    if (!from.groups.some((g) => g.api.location.type === "grid")) from.addGroup();
    return;
  }
  transfer(from, panel, state.dock, { floating: floatBox(state.dock) });
}
