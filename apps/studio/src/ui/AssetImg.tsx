import { useAssetUrl } from "./assetImg.ts";

type ImgProps = Omit<React.ComponentProps<"img">, "src"> & { src: string };

/** An `<img>` that also shows uploaded images. Until one loads (or if it's gone) it keeps its box. */
export function AssetImg({ src, style, className, alt, ...props }: ImgProps) {
  const url = useAssetUrl(src);
  if (!url)
    return alt ? (
      <span role="img" aria-label={alt} className={className} style={style} />
    ) : (
      <span aria-hidden className={className} style={style} />
    );
  return <img src={url} alt={alt} decoding="sync" style={style} className={className} {...props} />;
}
