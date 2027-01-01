import { RiFlaskLine, RiLayoutLeftLine, RiLayoutRightLine, RiPaletteLine } from "@remixicon/react";
import { extensions } from "@sprocket/lang";
import type { Command, CommandHotkey } from "../editor/shell/commands.ts";
import { revealContributedPanel } from "../editor/shell/dock/dock.ts";
import { evaluateWhen } from "./context.ts";
import { DEVTOOLS } from "./devtools/extension.ts";
import { runExtensionCommand } from "./host.ts";
import { EXTENSION_ICONS } from "./icons.ts";
import { colorThemeChoice, colorThemeKey, selectColorTheme } from "./themes.ts";

const devtoolsOn = () => extensions().some((e) => e.id === DEVTOOLS);

export function extensionCommands(): Command[] {
  const list: Command[] = [];
  for (const extension of extensions()) {
    const { id, name, contributes } = extension;
    for (const command of contributes.commands ?? [])
      list.push({
        id: `ext:${id}:${command.id}`,
        title: `${name}: ${command.title}`,
        menuTitle: command.title,
        group: command.menu ?? "Extensions",
        icon: command.icon && EXTENSION_ICONS[command.icon],
        ...(command.keybinding && { hotkeys: [command.keybinding as CommandHotkey] }),
        ...(command.when && { when: () => evaluateWhen(id, command.when) }),
        ...(command.disabledWhy && { disabledWhy: () => command.disabledWhy }),
        run: () => runExtensionCommand(id, command.id),
      });
    for (const panel of contributes.panels ?? [])
      list.push(
        panel.location === "devtools"
          ? {
              id: `ext:${id}:panel:${panel.id}`,
              title: `Devtools: ${panel.title}`,
              menuTitle: `Show ${panel.title} in Devtools`,
              group: "Extensions",
              icon: panel.icon ? EXTENSION_ICONS[panel.icon] : RiFlaskLine,
              when: () => devtoolsOn() && evaluateWhen(id, panel.when),
              run: () => revealContributedPanel(id, panel),
            }
          : panel.location === "activity"
            ? {
                id: `ext:${id}:panel:${panel.id}`,
                title: panel.title,
                group: "View",
                icon: panel.icon ? EXTENSION_ICONS[panel.icon] : RiLayoutLeftLine,
                when: () => evaluateWhen(id, panel.when),
                run: () => revealContributedPanel(id, panel),
              }
            : panel.location === "side" || panel.location === "bottom"
              ? {
                  id: `ext:${id}:panel:${panel.id}`,
                  title: panel.title,
                  group: "View",
                  icon: panel.icon ? EXTENSION_ICONS[panel.icon] : RiLayoutRightLine,
                  when: () => evaluateWhen(id, panel.when),
                  run: () => revealContributedPanel(id, panel),
                }
              : {
                  id: `ext:${id}:panel:${panel.id}`,
                  title: `${name}: Open ${panel.title}`,
                  menuTitle: `Open ${panel.title}`,
                  group: "Extensions",
                  icon: panel.icon ? EXTENSION_ICONS[panel.icon] : RiLayoutRightLine,
                  ...(panel.when && { when: () => evaluateWhen(id, panel.when) }),
                  run: () => revealContributedPanel(id, panel),
                },
      );
    for (const theme of contributes.themes ?? []) {
      const key = colorThemeKey({ extension: id, theme: theme.id });
      list.push({
        id: `ext:${id}:theme:${theme.id}`,
        title: `Theme: ${theme.label}`,
        group: "Theme",
        icon: RiPaletteLine,
        when: () => colorThemeKey(colorThemeChoice()) !== key,
        run: () => selectColorTheme({ extension: id, theme: theme.id }),
      });
    }
  }
  if (list.some((c) => c.group === "Theme"))
    list.push({
      id: "ext:theme.default",
      title: "Theme: Default",
      group: "Theme",
      icon: RiPaletteLine,
      when: () => colorThemeChoice() !== null,
      run: () => selectColorTheme(null),
    });
  return list;
}
