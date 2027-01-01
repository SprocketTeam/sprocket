import { RiArrowDownSLine, RiBrushLine, RiUploadLine } from "@remixicon/react";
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
import { assetRef, droppedAssetId, hasAssetDrag, isImage } from "../project/assets.ts";
import { useStudio } from "../project/store.ts";
import { openSpriteEditor } from "../editor/shell/dock/dock.ts";
import { AssetImg } from "./AssetImg.tsx";
import { ImageBrowser } from "./ImageBrowser.tsx";

const UPLOAD = "upload";
const EDIT = "edit";

interface Props {
  id?: string;
  value: string;
  /** No web link or emoji. */
  assetsOnly?: boolean;
  onChange: (value: string) => void;
}

/** One box for a picture: it opens the image browser, which also takes an upload, a web link, or an emoji. */
export function ImagePropEdit({ id, value, assetsOnly = false, onChange }: Props) {
  const [over, setOver] = useState(false);
  return (
    <div
      className={cn("flex min-w-0 flex-1 rounded-md", over && "ring-2 ring-primary")}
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
        onChange(assetRef(dropped));
      }}
    >
      <ImageBrowser
        field
        sources={!assetsOnly}
        id={id}
        label="Image"
        value={value}
        allowNone
        onEdit={openSpriteEditor}
        onChange={onChange}
      />
    </div>
  );
}

/**
 * Picks one of the project's images, with a preview of each; the list ends with Upload Image…,
 * and with Edit in Sprite Editor when it's for a property.
 */
export function ImageSelect({
  id,
  value,
  open,
  onOpenChange,
  onChange,
  onUpload,
  editable = false,
  thumb = true,
  placeholder = "None",
}: {
  id?: string;
  /** The picked image's asset ref, or null for none. */
  value: string | null;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onChange: (key: string) => void;
  onUpload: () => void;
  editable?: boolean;
  thumb?: boolean;
  placeholder?: string;
}) {
  const assets = useStudio((s) => s.project.assets);
  const images = (assets ?? []).filter(isImage);
  const asset = value ? images.find((a) => assetRef(a.id) === value) : undefined;
  const keys = [UPLOAD, ...images.map((a) => assetRef(a.id)), ...(editable && asset ? [EDIT] : [])];
  const labelOf = (key: string) =>
    key === UPLOAD
      ? "Upload Image…"
      : key === EDIT
        ? "Edit in Sprite Editor"
        : (images.find((a) => assetRef(a.id) === key)?.name ?? "Missing image");
  return (
    <Combobox<string>
      items={keys}
      value={value}
      open={open}
      onOpenChange={onOpenChange}
      itemToLabel={labelOf}
      onValueChange={(key) => {
        if (key === null) return;
        if (key === UPLOAD) onUpload();
        else if (key === EDIT) {
          if (asset) openSpriteEditor(asset.id);
        } else onChange(key);
      }}
      autoHighlight
    >
      <ComboboxTrigger
        id={id}
        chevron={false}
        data-field-control=""
        className="flex h-full min-w-0 flex-1 items-center gap-1.5 bg-transparent pl-1.5 text-left text-xs/relaxed outline-none"
      >
        {value && thumb && <Thumb src={value} />}
        <span className={cn("min-w-0 flex-1 truncate", !asset && "text-muted-fg")}>
          {value ? (asset?.name ?? "Missing image") : placeholder}
        </span>
        <span className="mr-0.5 flex size-6 shrink-0 items-center justify-center text-muted-fg">
          <RiArrowDownSLine className="size-3.5" />
        </span>
      </ComboboxTrigger>
      <ComboboxContent className="w-56">
        <ComboboxInput showTrigger={false} placeholder="Search images…" className="text-xs" />
        <ComboboxEmpty>No matches</ComboboxEmpty>
        <ComboboxList>
          {(key: string) => (
            <ComboboxItem key={key} value={key} className="gap-1.5 text-xs">
              {key === UPLOAD ? (
                <RiUploadLine className="size-4 text-muted-fg" />
              ) : key === EDIT ? (
                <RiBrushLine className="size-4 text-muted-fg" />
              ) : (
                <Thumb src={key} />
              )}
              <span className="truncate">{labelOf(key)}</span>
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}

function Thumb({ src }: { src: string }) {
  return (
    <AssetImg
      src={src}
      alt=""
      draggable={false}
      className="size-4 shrink-0 rounded-sm object-contain"
    />
  );
}
