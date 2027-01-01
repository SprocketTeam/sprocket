import { cleanSvg } from "@sprocket/safety/svg";

const PLAIN = /^(?:image\/(?:png|jpeg|gif|webp)|audio\/[\w.+-]+|font\/[\w.+-]+)$/;

/**
 * An asset's bytes, safe to give a URL. That URL is on Sprocket's own origin, so a page or an SVG
 * with scripts opened from it would run as the studio (ADR 0078).
 */
export async function drawable(blob: Blob): Promise<Blob> {
  const type = blob.type.split(";")[0]!.trim();
  if (type === "image/svg+xml") return new Blob([cleanSvg(await blob.text()) ?? ""], { type });
  return PLAIN.test(type) ? blob : new Blob([blob], { type: "application/octet-stream" });
}
