import { showQuickPick, type QuickPickItem } from "../editor/shell/quickPick.ts";
import {
  chooseBlockStyle,
  chooseEditorTheme,
  getThemeState,
  previewThemes,
  setModeTheme,
  shownTheme,
} from "../theme.ts";
import {
  chosenColorTheme,
  colorThemeChoice,
  colorThemeKey,
  contributedEditorTheme,
  contributedThemes,
  leaveColorTheme,
  previewContributedTheme,
  selectColorTheme,
} from "../extensions/themes.ts";
import { ThemeSwatch } from "../ui/ThemeSwatch.tsx";
import { findBlockStyle, type ThemeKind } from "./themes.ts";

const GROUPS: Record<ThemeKind, string> = { light: "Light Themes", dark: "Dark Themes" };

/** VS Code's theme list: the highlighted theme shows at once, Escape goes back. */
export function openColorThemePicker(kind?: ThemeKind) {
  const state = getThemeState();
  const shown = shownTheme().editor;
  const custom = state.blockStyles.filter((s) => s.id.startsWith("custom-"));
  const picked = colorThemeKey(colorThemeChoice());
  const fromExtension = (k: ThemeKind) => !!chosenColorTheme(k);
  const builtIn: QuickPickItem[] = state.editorThemes
    .filter((theme) => !kind || theme.kind === kind)
    .map((theme) => ({
      id: theme.id,
      label: theme.label,
      detail: theme.id.startsWith("custom-") ? "Custom" : undefined,
      group: kind ? undefined : GROUPS[theme.kind],
      checked:
        !fromExtension(theme.kind) &&
        (kind ? state.chosen[kind].id === theme.id : shown.id === theme.id),
      media: (
        <ThemeSwatch editor={theme} blocks={findBlockStyle(state.chosen.blocks, theme, custom)} />
      ),
      run: () => {
        leaveColorTheme(theme.kind);
        if (kind) setModeTheme(kind, theme.id);
        else chooseEditorTheme(theme);
      },
    }));
  const contributed: QuickPickItem[] = contributedThemes()
    .filter(({ theme }) => !kind || theme.base === kind)
    .map(({ extension, extensionName, theme }) => {
      const key = colorThemeKey({ extension, theme: theme.id });
      const editor = contributedEditorTheme(theme);
      return {
        id: `ext:${key}`,
        label: theme.label,
        detail: extensionName,
        group: kind ? undefined : GROUPS[theme.base],
        checked: picked === key,
        media: (
          <ThemeSwatch
            editor={editor}
            blocks={findBlockStyle(state.chosen.blocks, editor, custom)}
          />
        ),
        run: () => selectColorTheme({ extension, theme: theme.id }),
      };
    });
  const items = [...builtIn, ...contributed].sort((a, b) =>
    a.group === b.group ? 0 : a.group === GROUPS.light ? -1 : 1,
  );
  showQuickPick({
    title: kind ? `${kind === "dark" ? "Dark" : "Light"} Theme` : "Color Theme",
    placeholder: "Select a color theme",
    items,
    onHighlight: (item) => {
      const theme = item && state.editorThemes.find((t) => t.id === item.id);
      const extension = contributedThemes().find(
        (c) => `ext:${colorThemeKey({ extension: c.extension, theme: c.theme.id })}` === item?.id,
      );
      if (extension) previewContributedTheme(extension.theme);
      else previewThemes(theme ? { editor: theme } : null);
    },
    onDismiss: () => previewThemes(null),
  });
}

export function openBlockStylePicker() {
  const state = getThemeState();
  const editor = shownTheme().editor;
  const custom = state.blockStyles.filter((s) => s.id.startsWith("custom-"));
  const auto = findBlockStyle("auto", editor, custom);
  const items: QuickPickItem[] = [
    {
      id: "auto",
      label: "Auto",
      detail: `Follows the theme (${auto.label})`,
      checked: state.chosen.blocks === "auto",
      media: <ThemeSwatch editor={editor} blocks={auto} />,
      run: () => chooseBlockStyle("auto"),
    },
    ...state.blockStyles.map((style) => ({
      id: style.id,
      label: style.label,
      detail: style.id.startsWith("custom-") ? "Custom" : undefined,
      checked: state.chosen.blocks === style.id,
      media: <ThemeSwatch editor={editor} blocks={style} />,
      run: () => chooseBlockStyle(style.id),
    })),
  ];
  showQuickPick({
    title: "Block Colors",
    placeholder: "Select how blocks are colored",
    items,
    onHighlight: (item) => {
      const style =
        item?.id === "auto" ? auto : item && state.blockStyles.find((s) => s.id === item.id);
      previewThemes(style ? { blocks: style } : null);
    },
    onDismiss: () => previewThemes(null),
  });
}
