import { useAccount } from "../account/client.ts";
import { useClosedTabs } from "../editor/shell/recentlyClosed.ts";
import { useProjects } from "../editor/projects/projectDialogs.ts";
import { useContextVersion } from "../extensions/context.ts";
import { useExtensions } from "../extensions/installed.ts";
import { useColorThemeChoice } from "../extensions/themes.ts";
import { shownSceneId, useStudio } from "../project/store.ts";
import { useKeybindings } from "../settings/keybindings.ts";
import { useSetting } from "../settings.ts";
import { useTheme, useThemeState } from "../theme.ts";
import type { MenuContext } from "./menuModel.ts";

/** Re-renders when anything the menus show changes, and gives what `buildMenu` needs. */
export function useMenuContext(openPalette: () => void): Omit<MenuContext, "textFocus"> {
  const bindings = useKeybindings();
  const projects = useProjects();
  const current = useStudio((s) => s.workspace);
  useStudio((s) => s.project);
  useStudio(shownSceneId);
  useStudio((s) => s.owner);
  useContextVersion();
  useStudio((s) => s.running);
  useStudio((s) => s.timeline.length);
  useTheme();
  useSetting("appearance.blockColors");
  useSetting("accessibility.reduceMotion");
  useThemeState();
  useExtensions();
  useColorThemeChoice();
  const closedTabs = useClosedTabs();
  const account = useAccount();
  const recent = projects
    .filter((p) => p.id !== current)
    .slice(0, 8)
    .map((p) => ({ id: p.id, name: p.name, file: p.file }));
  return { bindings, recent, closedTabs, openPalette, account };
}
