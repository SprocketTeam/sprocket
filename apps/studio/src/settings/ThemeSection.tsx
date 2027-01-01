import { RiArrowDownSLine, RiDeleteBinLine, RiFileCopyLine, RiPencilLine } from "@remixicon/react";
import { useEffect, useState } from "react";
import { Button } from "@sprocket/ui/chrome/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@sprocket/ui/chrome/dropdown-menu";
import { Input } from "@sprocket/ui/chrome/input";
import { parseCssColor } from "@sprocket/ui/lib/css-color";
import {
  deleteCustomBlockStyle,
  deleteCustomTheme,
  previewThemes,
  saveCustomBlockStyle,
  saveCustomTheme,
  shownTheme,
  useThemeState,
} from "../theme.ts";
import { ColorEdit } from "../ui/ColorEdit.tsx";
import { ThemeSwatch } from "../ui/ThemeSwatch.tsx";
import { openBlockStylePicker } from "./themePicker.tsx";
import {
  BLOCK_CATEGORIES,
  BLOCK_STYLES,
  copyLabel,
  duplicateBlockStyle,
  duplicateEditorTheme,
  EDITOR_THEMES,
  EDITOR_TOKENS,
  findBlockStyle,
  isHex,
  newCustomId,
  type BlockCategory,
  type BlockStyle,
  type CustomBlockStyle,
  type CustomEditorTheme,
  type DropdownStyle,
  type EditorTheme,
  type EditorToken,
} from "./themes.ts";

const isCustom = (id: string) => id.startsWith("custom-");

function SwatchButton({
  id,
  label,
  editor,
  blocks,
  onClick,
}: {
  id: string;
  label: string;
  editor: EditorTheme;
  blocks: BlockStyle;
  onClick: () => void;
}) {
  return (
    <Button
      id={id}
      variant="outline"
      className="mt-2 h-auto w-full max-w-56 justify-start gap-2.5 py-1.5 pl-1.5"
      onClick={onClick}
    >
      <ThemeSwatch editor={editor} blocks={blocks} className="h-9 w-14" />
      <span className="truncate">{label}</span>
      <RiArrowDownSLine className="ml-auto text-muted-fg" />
    </Button>
  );
}

export function BlockStyleControl({ id }: { id: string }) {
  const state = useThemeState();
  const shown = shownTheme();
  const style = state.blockStyles.find((s) => s.id === state.chosen.blocks);
  return (
    <SwatchButton
      id={id}
      label={style ? style.label : `Auto (${shown.blocks.label})`}
      editor={shown.editor}
      blocks={shown.blocks}
      onClick={openBlockStylePicker}
    />
  );
}

type Editing = { type: "theme" | "blocks"; id: string } | null;

export function CustomThemesControl() {
  const state = useThemeState();
  const [editing, setEditing] = useState<Editing>(null);
  const shown = shownTheme();
  const customThemes = state.editorThemes.filter((t) => isCustom(t.id));
  const customStyles = state.blockStyles.filter((s) => isCustom(s.id));
  const taken = [...customThemes, ...customStyles];

  const copyTheme = (source: EditorTheme) => {
    const id = newCustomId(taken);
    saveCustomTheme(duplicateEditorTheme(source, id, copyLabel(source.label, state.editorThemes)));
    setEditing({ type: "theme", id });
  };
  const copyStyle = (source: BlockStyle) => {
    const id = newCustomId(taken);
    saveCustomBlockStyle(
      duplicateBlockStyle(source, id, copyLabel(source.label, state.blockStyles)),
    );
    setEditing({ type: "blocks", id });
  };

  return (
    <div className="mt-2 flex flex-col gap-1">
      {customThemes.length + customStyles.length === 0 && (
        <p className="text-xs text-muted-fg">No custom themes</p>
      )}
      {customThemes.map((theme) => (
        <CustomRow
          key={theme.id}
          label={theme.label}
          detail={theme.kind === "dark" ? "Dark theme" : "Light theme"}
          swatch={
            <ThemeSwatch
              editor={theme}
              blocks={findBlockStyle(state.chosen.blocks, theme, customStyles)}
            />
          }
          editing={editing?.id === theme.id}
          onEdit={() =>
            setEditing(editing?.id === theme.id ? null : { type: "theme", id: theme.id })
          }
          onDelete={() => {
            if (editing?.id === theme.id) setEditing(null);
            deleteCustomTheme(theme.id);
          }}
        />
      ))}
      {customStyles.map((style) => (
        <CustomRow
          key={style.id}
          label={style.label}
          detail="Block colors"
          swatch={<ThemeSwatch editor={shown.editor} blocks={style} />}
          editing={editing?.id === style.id}
          onEdit={() =>
            setEditing(editing?.id === style.id ? null : { type: "blocks", id: style.id })
          }
          onDelete={() => {
            if (editing?.id === style.id) setEditing(null);
            deleteCustomBlockStyle(style.id);
          }}
        />
      ))}
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="outline" size="sm" className="mt-1 w-fit" />}>
          <RiFileCopyLine /> Start from…
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="min-w-56">
          <DropdownMenuGroup>
            <DropdownMenuLabel>Themes</DropdownMenuLabel>
            {state.editorThemes.map((theme) => (
              <DropdownMenuItem key={theme.id} onClick={() => copyTheme(theme)}>
                <ThemeSwatch
                  editor={theme}
                  blocks={findBlockStyle(state.chosen.blocks, theme, customStyles)}
                />
                {theme.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuLabel>Block Colors</DropdownMenuLabel>
            {state.blockStyles.map((style) => (
              <DropdownMenuItem key={style.id} onClick={() => copyStyle(style)}>
                <ThemeSwatch editor={shown.editor} blocks={style} />
                {style.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      {editing?.type === "theme" && (
        <EditorThemeEditor key={editing.id} id={editing.id} onDone={() => setEditing(null)} />
      )}
      {editing?.type === "blocks" && (
        <BlockStyleEditor key={editing.id} id={editing.id} onDone={() => setEditing(null)} />
      )}
    </div>
  );
}

function CustomRow({
  label,
  detail,
  swatch,
  editing,
  onEdit,
  onDelete,
}: {
  label: string;
  detail: string;
  swatch: React.ReactNode;
  editing: boolean;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="flex items-center gap-2 text-xs">
      {swatch}
      <span className="min-w-0 truncate font-medium">{label}</span>
      <span className="hidden min-w-0 truncate text-muted-fg @xs/settings:inline">{detail}</span>
      <div className="ml-auto flex shrink-0 gap-0.5">
        <Button
          size="icon-sm"
          variant="ghost"
          tooltip={editing ? "Close Editor" : "Edit"}
          aria-pressed={editing}
          className="aria-pressed:bg-accent"
          onClick={onEdit}
        >
          <RiPencilLine />
        </Button>
        <Button
          size="icon-sm"
          variant="ghost"
          tooltip="Delete"
          confirm={{
            title: `Delete “${label}”?`,
            description: "Anything using it goes back to the built-in theme.",
            action: "Delete",
          }}
          onClick={onDelete}
        >
          <RiDeleteBinLine />
        </Button>
      </div>
    </div>
  );
}

// --- Editors --------------------------------------------------------------------------------

const TOKEN_LABELS: Record<EditorToken, string> = {
  background: "Background",
  card: "Panels",
  popover: "Menus and Dialogs",
  tooltip: "Tooltips",
  muted: "Quiet Fill",
  accent: "Hover and Selection",
  secondary: "Secondary Buttons",
  fg: "Text",
  "muted-fg": "Secondary Text",
  primary: "Primary",
  "primary-fg": "Text on Primary",
  border: "Dividers",
  input: "Field Outlines",
  ring: "Focus Ring",
  destructive: "Error",
  success: "Success",
  "success-fg": "Text on Success",
  warning: "Warning",
  info: "Info",
  "canvas-grid": "Canvas Grid",
  "canvas-scrollbar": "Canvas Scrollbar",
};

const CATEGORY_LABELS: Record<BlockCategory, string> = {
  event: "Events",
  control: "Control",
  looks: "Looks",
  sound: "Sound",
  operator: "Operators",
  variable: "Variables",
  list: "Lists",
  function: "Functions",
  node: "Nodes",
  extension: "Extensions",
  comment: "Comments",
};

const SHADES = [
  ["primary", "Fill"],
  ["secondary", "Inner"],
  ["tertiary", "Edge"],
] as const;

const DROPDOWN_LABELS: Record<keyof DropdownStyle, string> = {
  background: "Menu Background",
  border: "Menu Outline",
  highlight: "Highlighted Item",
  text: "Menu Text",
  input: "Search Field",
};

const hex2 = (n: number) =>
  Math.round(Math.min(Math.max(n, 0), 255))
    .toString(16)
    .padStart(2, "0");

/** ColorEdit accepts any CSS color; themes store hex. */
function toHex(text: string): string | null {
  if (isHex(text)) return text.toLowerCase();
  const c = parseCssColor(text);
  if (!c) return null;
  return `#${hex2(c.r)}${hex2(c.g)}${hex2(c.b)}${c.a < 1 ? hex2(c.a * 255) : ""}`;
}

function ColorRow({
  id,
  label,
  value,
  fallback,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  fallback: string;
  onChange: (hex: string) => void;
}) {
  return (
    <div className="grid items-center gap-x-2 gap-y-0.5 @sm/theme-editor:grid-cols-[9rem_minmax(0,1fr)]">
      <label htmlFor={id} className="truncate text-xs text-muted-fg">
        {label}
      </label>
      <ColorEdit
        id={id}
        name={label}
        value={value}
        defaultValue={fallback}
        onChange={(text) => {
          const hex = toHex(text);
          if (hex) onChange(hex);
        }}
      />
    </div>
  );
}

function EditorShell({
  label,
  swatch,
  onRename,
  onDone,
  children,
}: {
  label: string;
  swatch: React.ReactNode;
  onRename: (label: string) => void;
  onDone: () => void;
  children: React.ReactNode;
}) {
  const [name, setName] = useState(label);
  const commit = () => {
    const trimmed = name.trim().slice(0, 60);
    if (trimmed && trimmed !== label) onRename(trimmed);
    else setName(label);
  };
  return (
    <div className="@container/theme-editor mt-2 flex flex-col gap-3 rounded-md border bg-card p-3">
      <div className="flex items-center gap-3">
        {swatch}
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <label htmlFor="theme-name" className="text-xs text-muted-fg">
            Name
          </label>
          <Input
            id="theme-name"
            value={name}
            maxLength={60}
            onChange={(e) => setName(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => e.key === "Enter" && commit()}
            className="h-7"
          />
        </div>
        <Button size="sm" variant="secondary" className="self-end" onClick={onDone}>
          Done
        </Button>
      </div>
      <p className="text-xs text-muted-fg">
        The studio shows this theme while you edit it. Changes are saved as you make them.
      </p>
      {children}
    </div>
  );
}

function EditorThemeEditor({ id, onDone }: { id: string; onDone: () => void }) {
  const state = useThemeState();
  const theme = state.editorThemes.find((t) => t.id === id);
  useEffect(() => {
    if (theme) previewThemes({ editor: theme });
  }, [theme]);
  useEffect(() => () => previewThemes(null), []);
  if (!theme) return null;
  const base = EDITOR_THEMES.find((t) => t.id === theme.kind)!;
  const save = (patch: Partial<CustomEditorTheme>) =>
    saveCustomTheme({
      id: theme.id,
      label: theme.label,
      kind: theme.kind,
      colors: theme.colors,
      blocks: theme.blocks,
      ...patch,
    });
  const customStyles = state.blockStyles.filter((s) => isCustom(s.id));
  return (
    <EditorShell
      label={theme.label}
      swatch={
        <ThemeSwatch
          editor={theme}
          blocks={findBlockStyle(state.chosen.blocks, theme, customStyles)}
          className="h-12 w-20"
        />
      }
      onRename={(label) => save({ label })}
      onDone={onDone}
    >
      <div className="flex flex-col gap-1.5">
        {EDITOR_TOKENS.map((token) => (
          <ColorRow
            key={token}
            id={`theme-${token}`}
            label={TOKEN_LABELS[token]}
            value={theme.colors[token]}
            fallback={base.colors[token]}
            onChange={(hex) => save({ colors: { ...theme.colors, [token]: hex } })}
          />
        ))}
      </div>
    </EditorShell>
  );
}

function TintRow({
  id,
  label,
  value,
  fallback,
  sample,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  fallback: string;
  sample: string;
  onChange: (value: string) => void;
}) {
  const amount = /^edge (\d{1,3})%$/.exec(value)?.[1];
  if (amount === undefined)
    return (
      <div className="flex flex-wrap items-center gap-1">
        <div className="min-w-0 flex-1 basis-48">
          <ColorRow id={id} label={label} value={value} fallback={fallback} onChange={onChange} />
        </div>
        <Button size="sm" variant="ghost" onClick={() => onChange("edge 20%")}>
          Use Block Color
        </Button>
      </div>
    );
  return (
    <div className="grid items-center gap-x-2 gap-y-0.5 @sm/theme-editor:grid-cols-[9rem_minmax(0,1fr)]">
      <label htmlFor={id} className="truncate text-xs text-muted-fg">
        {label}
      </label>
      <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-fg">
        <span>Block fill with</span>
        <Input
          id={id}
          type="number"
          min={0}
          max={100}
          value={amount}
          onChange={(e) => {
            const n = Math.round(Number(e.target.value));
            if (Number.isFinite(n) && n >= 0 && n <= 100) onChange(`edge ${n}%`);
          }}
          className="h-7 w-16"
        />
        <span>% edge color</span>
        <Button size="sm" variant="ghost" className="ml-auto" onClick={() => onChange(sample)}>
          Use a Color
        </Button>
      </div>
    </div>
  );
}

function BlockStyleEditor({ id, onDone }: { id: string; onDone: () => void }) {
  const state = useThemeState();
  const style = state.blockStyles.find((s) => s.id === id);
  useEffect(() => {
    if (style) previewThemes({ blocks: style });
  }, [style]);
  useEffect(() => () => previewThemes(null), []);
  if (!style) return null;
  const base = BLOCK_STYLES.find((s) => s.id === style.base)!;
  const save = (patch: Partial<CustomBlockStyle>) =>
    saveCustomBlockStyle({ ...duplicateBlockStyle(style, style.id, style.label), ...patch });
  return (
    <EditorShell
      label={style.label}
      swatch={<ThemeSwatch editor={shownTheme().editor} blocks={style} className="h-12 w-20" />}
      onRename={(label) => save({ label })}
      onDone={onDone}
    >
      <h3 className="text-xs font-semibold">Blocks</h3>
      <div className="flex flex-col gap-1.5">
        <ColorRow
          id="blocks-text"
          label="Block Text"
          value={style.text}
          fallback={base.text}
          onChange={(text) => save({ text })}
        />
        <ColorRow
          id="blocks-literal-fill"
          label="Value Fill"
          value={style.literal.fill}
          fallback={base.literal.fill}
          onChange={(fill) => save({ literal: { ...style.literal, fill } })}
        />
        <ColorRow
          id="blocks-literal-text"
          label="Value Text"
          value={style.literal.text}
          fallback={base.literal.text}
          onChange={(text) => save({ literal: { ...style.literal, text } })}
        />
        <TintRow
          id="blocks-slot"
          label="Empty Slot"
          value={style.slot === "edge" ? "edge 100%" : style.slot}
          fallback={base.slot === "edge" ? "#000000" : base.slot}
          sample={style.categories.event.tertiary}
          onChange={(slot) => save({ slot: slot.startsWith("edge") ? "edge" : slot })}
        />
      </div>
      <h3 className="text-xs font-semibold">Categories</h3>
      <div className="flex flex-col gap-3">
        {BLOCK_CATEGORIES.map((category) => (
          <div key={category} className="flex flex-col gap-1.5">
            <span className="text-xs font-medium">{CATEGORY_LABELS[category]}</span>
            {SHADES.map(([shade, label]) => (
              <ColorRow
                key={shade}
                id={`blocks-${category}-${shade}`}
                label={label}
                value={style.categories[category][shade]}
                fallback={base.categories[category][shade]}
                onChange={(hex) =>
                  save({
                    categories: {
                      ...style.categories,
                      [category]: { ...style.categories[category], [shade]: hex },
                    },
                  })
                }
              />
            ))}
          </div>
        ))}
      </div>
      <h3 className="text-xs font-semibold">Dropdown Menus</h3>
      <div className="flex flex-col gap-1.5">
        {(Object.keys(DROPDOWN_LABELS) as (keyof DropdownStyle)[]).map((key) =>
          key === "text" ? (
            <ColorRow
              key={key}
              id={`dropdown-${key}`}
              label={DROPDOWN_LABELS[key]}
              value={style.dropdown.text}
              fallback={base.dropdown.text}
              onChange={(text) => save({ dropdown: { ...style.dropdown, text } })}
            />
          ) : (
            <TintRow
              key={key}
              id={`dropdown-${key}`}
              label={DROPDOWN_LABELS[key]}
              value={style.dropdown[key]}
              fallback={isHex(base.dropdown[key]) ? base.dropdown[key] : "#000000"}
              sample={style.categories.event.primary}
              onChange={(value) => save({ dropdown: { ...style.dropdown, [key]: value } })}
            />
          ),
        )}
      </div>
    </EditorShell>
  );
}
