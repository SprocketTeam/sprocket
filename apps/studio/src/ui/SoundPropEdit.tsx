import { RiArrowDownSLine, RiCloseLine, RiUploadLine, RiVolumeUpLine } from "@remixicon/react";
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
  isSound,
} from "../project/assets.ts";
import { useStudio } from "../project/store.ts";
import { pickImages } from "../editor/projects/images.ts";
import { Hint } from "./Hint.tsx";
import { SoundPreviewDialog } from "./WaveformPlayer.tsx";
import { SoundPreviewButton } from "./SoundPreviewButton.tsx";
import { useSoundPlaying } from "./soundPreview.ts";

const UPLOAD = "upload";

interface Props {
  id?: string;
  value: string;
  onChange: (value: string) => void;
}

/** One box for a sound: pick from the project's sounds, upload one, preview it, or clear it. */
export function SoundPropEdit({ id, value, onChange }: Props) {
  const [over, setOver] = useState(false);
  const [picking, setPicking] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const project = useStudio((s) => s.project);
  const sounds = (project.assets ?? []).filter(isSound);
  const soundId = assetIdOf(value);
  const asset = soundId ? sounds.find((a) => a.id === soundId) : undefined;
  const playing = useSoundPlaying(asset?.id ?? "");
  const keys = [UPLOAD, ...sounds.map((a) => assetRef(a.id))];
  const labelOf = (key: string) =>
    key === UPLOAD
      ? "Upload Sound…"
      : (sounds.find((a) => assetRef(a.id) === key)?.name ?? "Missing sound");
  const upload = () =>
    void pickImages().then((added) => {
      const sound = added.find(isSound);
      if (sound) onChange(assetRef(sound.id));
    });

  return (
    <InputGroup
      className={cn("group/sound", over && "ring-2 ring-primary")}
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
        if (dropAsset && isSound(dropAsset)) onChange(assetRef(dropped));
      }}
    >
      <InputGroupAddon>
        {/* The icon turns into Preview on hover, in its own spot. */}
        <span className="relative flex size-6 items-center justify-center">
          <RiVolumeUpLine
            className={cn(
              "size-4 text-muted-fg",
              asset && "group-focus-within/sound:opacity-0 group-hover/sound:opacity-0",
              playing && "opacity-0",
            )}
          />
          {asset && (
            <SoundPreviewButton
              id={asset.id}
              play="Preview"
              className="absolute inset-0 size-6 text-muted-fg opacity-0 group-focus-within/sound:opacity-100 group-hover/sound:opacity-100"
            />
          )}
        </span>
      </InputGroupAddon>
      <Combobox<string>
        items={keys}
        value={asset ? value : null}
        open={picking}
        onOpenChange={setPicking}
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
          onDoubleClick={() => {
            if (!asset) return;
            setPicking(false);
            setPreviewing(true);
          }}
          className="flex h-full min-w-0 flex-1 cursor-default items-center gap-1.5 bg-transparent pl-1.5 text-left text-xs/relaxed outline-none"
        >
          <span className={cn("min-w-0 flex-1 truncate", !asset && "text-muted-fg")}>
            {soundId ? (asset?.name ?? "Missing sound") : "None"}
          </span>
          <span className="mr-0.5 flex size-6 shrink-0 items-center justify-center text-muted-fg">
            <RiArrowDownSLine className="size-3.5" />
          </span>
        </ComboboxTrigger>
        <ComboboxContent className="w-56">
          <ComboboxInput showTrigger={false} placeholder="Search sounds…" className="text-xs" />
          <ComboboxEmpty>No matches</ComboboxEmpty>
          <ComboboxList>
            {(key: string) => (
              <ComboboxItem key={key} value={key} className="gap-1.5 text-xs">
                {key === UPLOAD ? (
                  <RiUploadLine className="size-4 text-muted-fg" />
                ) : (
                  <RiVolumeUpLine className="size-4 text-muted-fg" />
                )}
                <span className="truncate">{labelOf(key)}</span>
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
      {asset && (
        <InputGroupAddon align="inline-end">
          <Hint label="Clear" side="top">
            <InputGroupButton
              size="icon-xs"
              aria-label="Clear sound"
              className="text-muted-fg"
              onClick={() => onChange("")}
            >
              <RiCloseLine />
            </InputGroupButton>
          </Hint>
        </InputGroupAddon>
      )}
      <SoundPreviewDialog
        id={previewing ? (asset?.id ?? null) : null}
        onClose={() => setPreviewing(false)}
      />
    </InputGroup>
  );
}
