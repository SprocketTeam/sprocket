import { RiArrowDownSLine } from "@remixicon/react";
import { Button } from "@sprocket/ui/chrome/button";
import { SegmentedControl, SegmentedControlItem } from "@sprocket/ui/chrome/segmented-control";
import { setThemeSetting, useThemeSetting, useThemeState, type ThemeSetting } from "../theme.ts";
import {
  chosenColorTheme,
  contributedEditorTheme,
  useColorThemeChoice,
} from "../extensions/themes.ts";
import { useOwnSetting } from "../settings.ts";
import { BlockStyleControl } from "./ThemeSection.tsx";
import { ThemePreview } from "./ThemePreview.tsx";
import { openColorThemePicker } from "./themePicker.tsx";
import { accentColor, onAccent, type ThemeKind } from "./themes.ts";

const MODES = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];
const SCHEMES = [
  { value: "auto", label: "Auto" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];
const KINDS: { kind: ThemeKind; label: string }[] = [
  { kind: "light", label: "Light" },
  { kind: "dark", label: "Dark" },
];

function Choice({
  label,
  part,
  options,
}: {
  label: string;
  part: keyof ThemeSetting;
  options: typeof MODES;
}) {
  const value = useThemeSetting()[part];
  return (
    <>
      <span className="text-muted-fg">{label}</span>
      <SegmentedControl
        aria-label={label}
        className="w-full"
        value={value}
        onValueChange={(next) => setThemeSetting({ [part]: next })}
      >
        {options.map((o) => (
          <SegmentedControlItem key={o.value} value={o.value} className="h-5 flex-1 text-2xs">
            {o.label}
          </SegmentedControlItem>
        ))}
      </SegmentedControl>
    </>
  );
}

function ModePreview({ id, kind, label }: { id: string; kind: ThemeKind; label: string }) {
  const state = useThemeState();
  const accent = useOwnSetting("appearance.accent");
  useColorThemeChoice();
  const contributed = chosenColorTheme(kind);
  const previewing = state[kind].editor !== state.chosen[kind];
  const editor =
    contributed && !previewing ? contributedEditorTheme(contributed) : state[kind].editor;
  const fill = editor.highContrast ? undefined : accentColor(accent, kind);
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <ThemePreview
        editor={editor}
        blocks={state[kind].blocks}
        primary={fill ? { fill, text: onAccent(accent) } : undefined}
      />
      <div className="flex items-center gap-3 text-xs">
        <span className="text-muted-fg">{label}</span>
        <Button
          id={id}
          size="sm"
          variant="outline"
          className="min-w-0 flex-1 justify-between"
          onClick={() => openColorThemePicker(kind)}
        >
          <span className="truncate">{editor.label}</span>
          <RiArrowDownSLine className="text-muted-fg" />
        </Button>
      </div>
    </div>
  );
}

export function ThemeSettingControl({ id }: { id: string }) {
  return (
    <div className="mt-2 flex max-w-2xl flex-col gap-3">
      <div className="grid max-w-72 grid-cols-[auto_1fr] items-center gap-x-3 text-xs">
        <Choice label="Mode" part="mode" options={MODES} />
      </div>
      <div className="grid gap-4 @xl/settings:grid-cols-2">
        {KINDS.map(({ kind, label }) => (
          <ModePreview
            key={kind}
            id={kind === "light" ? id : `${id}-dark`}
            kind={kind}
            label={label}
          />
        ))}
      </div>
      <div className="grid max-w-80 grid-cols-[auto_1fr] items-center gap-x-3 gap-y-2 text-xs">
        <span className="text-muted-fg">Blocks</span>
        <div className="-mt-2">
          <BlockStyleControl id={`${id}-blocks`} />
        </div>
        <Choice label="Scene Editor" part="scene" options={SCHEMES} />
        <Choice label="Image Background" part="preview" options={SCHEMES} />
      </div>
    </div>
  );
}
