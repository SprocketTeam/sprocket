import { useAssetUrl } from "../../../ui/assetImg.ts";

export function SliderInput({
  thumbImage,
  style,
  ...props
}: React.ComponentProps<"input"> & { thumbImage: string }) {
  const url = useAssetUrl(thumbImage);
  return (
    <input
      {...props}
      data-thumb-image={url ? true : undefined}
      style={
        url
          ? ({ ...style, "--thumb-image": `url(${JSON.stringify(url)})` } as React.CSSProperties)
          : style
      }
    />
  );
}
