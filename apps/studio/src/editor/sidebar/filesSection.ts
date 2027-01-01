import { store } from "../../project/store.ts";
import { choicesAt, showsBy } from "../shell/dock/choices.ts";
import { projectChoicesKey } from "../shell/dock/views.ts";
import { expandSection, hideSection } from "./sections.ts";
import { getSidebar, showSidebar } from "./sidebar.ts";

/** A game starts from its scenes, so its files stay out of the Explorer until they're asked for. */
export const filesDefaultHidden = (type: string) => type === "game";

const sectionShown = () =>
  showsBy(
    choicesAt(projectChoicesKey(store.state.workspace)),
    "explorer/files",
    !filesDefaultHidden(store.state.project.type),
  );

/** Whether the Explorer is open with Project Files in it. */
export function filesShown() {
  const { open, view } = getSidebar();
  return open && view === "explorer" && sectionShown();
}

export function toggleFiles() {
  const hide = filesShown();
  hideSection("explorer", { id: "files", title: "", perProject: true }, hide);
  if (hide) return;
  showSidebar("explorer");
  expandSection("explorer", "files");
}
