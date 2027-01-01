import { kept } from "../../hot.ts";

const formats = kept(import.meta.hot, "formats", () => new Map<string, () => void>());

export function registerTextFormat(scriptId: string, format: () => void) {
  formats.set(scriptId, format);
  return () => {
    if (formats.get(scriptId) === format) formats.delete(scriptId);
  };
}

export const textFormat = (scriptId: string) => formats.get(scriptId);
