import { RiArrowDownSLine, RiCloseLine, RiFontSize, RiUploadLine } from "@remixicon/react";
import { cn } from "@sprocket/ui/lib/utils";
import { useState } from "react";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
} from "@sprocket/ui/chrome/combobox";
import { InputGroup, InputGroupAddon, InputGroupButton } from "@sprocket/ui/chrome/input-group";
import {
  assetIdOf,
  assetRef,
  droppedAssetId,
  findAsset,
  hasAssetDrag,
  isFont,
} from "../project/assets.ts";
import { fontFamily } from "../project/fonts.ts";
import { useStudio } from "../project/store.ts";
import { pickImages } from "../editor/projects/images.ts";
import { SceneFonts } from "../editor/scene/SceneFonts.tsx";
import { Hint } from "./Hint.tsx";

const UPLOAD = "upload";

/** One box for a font: pick from the project's fonts, upload one, or clear it. */
export function FontPropEdit({
  id,
  value,
  onChange,
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const [over, setOver] = useState(false);
  const project = useStudio((s) => s.project);
  const fonts = (project.assets ?? []).filter(isFont);
  const fontId = assetIdOf(value);
  const asset = fontId ? fonts.find((a) => a.id === fontId) : undefined;
  const nameOf = (name: string) => name.replace(/\.[^.]+$/, "");
  const labelOf = (key: string) => {
    if (key === UPLOAD) return "Upload Font…";
    const found = fonts.find((a) => assetRef(a.id) === key);
    return found ? nameOf(found.name) : "Missing font";
  };
  const upload = () =>
    void pickImages().then((added) => {
      const font = added.find(isFont);
      if (font) onChange(assetRef(font.id));
    });

  return (
    <InputGroup
      className={cn(over && "ring-2 ring-primary")}
      onDragOver={(e) => {
        if (!hasAssetDrag(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        setOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(e) => {
        setOver(false);
        const dropped = droppedAssetId(e);
        if (!dropped) return;
        e.preventDefault();
        const dropAsset = findAsset(project, dropped);
        if (dropAsset && isFont(dropAsset)) onChange(assetRef(dropped));
      }}
    >
      <SceneFonts />
      <Combobox<string>
        items={[UPLOAD, ...fonts.map((a) => assetRef(a.id))]}
        value={asset ? value : null}
        itemToLabel={labelOf}
        onValueChange={(key) => {
          if (key === null) return;
          if (key === UPLOAD) upload();
          else onChange(key);
        }}
        autoHighlight
      >
        <ComboboxTrigger
          id={id}
          chevron={false}
          data-field-control=""
          className="flex h-full min-w-0 flex-1 items-center gap-1.5 bg-transparent pl-2 text-left text-xs/relaxed outline-none"
        >
          <span className={cn("min-w-0 flex-1 truncate", !asset && "text-muted-fg")}>
            {fontId ? (asset ? nameOf(asset.name) : "Missing font") : "Default"}
          </span>
          <span className="mr-0.5 flex size-6 shrink-0 items-center justify-center text-muted-fg">
            <RiArrowDownSLine className="size-3.5" />
          </span>
        </ComboboxTrigger>
        <ComboboxContent className="w-56">
          <ComboboxInput showTrigger={false} placeholder="Search fonts…" className="text-xs" />
          <ComboboxEmpty>No matches</ComboboxEmpty>
          <ComboboxList>
            {(key: string) => (
              <ComboboxItem key={key} value={key} className="gap-1.5 text-xs">
                {key === UPLOAD ? (
                  <RiUploadLine className="size-4 text-muted-fg" />
                ) : (
                  <RiFontSize className="size-4 text-muted-fg" />
                )}
                <span className="truncate" style={{ fontFamily: fontFamily(key) }}>
                  {labelOf(key)}
                </span>
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
      {fontId && (
        <InputGroupAddon align="inline-end">
          <Hint label="Clear" side="top">
            <InputGroupButton
              size="icon-xs"
              aria-label="Clear font"
              className="text-muted-fg"
              onClick={() => onChange("")}
            >
              <RiCloseLine />
            </InputGroupButton>
          </Hint>
        </InputGroupAddon>
      )}
    </InputGroup>
  );
}
