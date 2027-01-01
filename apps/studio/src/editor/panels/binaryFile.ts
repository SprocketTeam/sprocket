import { fontTypeOf, imageTypeOf, soundTypeOf } from "../../project/assets.ts";

const OTHER_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  zip: "application/zip",
};

/** A file's MIME type from its name's extension. */
export function typeOfPath(path: string): string {
  const name = path.slice(path.lastIndexOf("/") + 1);
  const file = { name, type: "" };
  return (
    imageTypeOf(file) ??
    soundTypeOf(file) ??
    fontTypeOf(file) ??
    OTHER_TYPES[name.split(".").pop()?.toLowerCase() ?? ""] ??
    "application/octet-stream"
  );
}

/** Bytes, or text with characters text files don't have. */
export function isBinaryContent(content: string | Uint8Array | undefined) {
  if (content === undefined) return false;
  return typeof content !== "string" || content.slice(0, 8000).includes("\u0000");
}

export const bytesOf = (content: string | Uint8Array | undefined) =>
  content === undefined
    ? undefined
    : typeof content === "string"
      ? new TextEncoder().encode(content)
      : content;
