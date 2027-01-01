import { isRecord } from "../isRecord.ts";

export type ClipboardMessage =
  | { type: "clipboard-read"; call: number }
  | { type: "clipboard-write"; call: number; text: string };

const MAX_TEXT = 5_000_000;

export function parseClipboardMessage(data: unknown): ClipboardMessage | undefined {
  if (!isRecord(data) || typeof data.call !== "number" || !Number.isSafeInteger(data.call)) return;
  const { type, call, text } = data;
  if (type === "clipboard-read") return { type, call };
  if (type === "clipboard-write" && typeof text === "string" && text.length <= MAX_TEXT)
    return { type, call, text };
}

/** Runs `use` on the clipboard, or throws with the browser's own reason. */
async function attempt<T>(verb: string, use: (clipboard: Clipboard) => Promise<T>): Promise<T> {
  const clipboard = navigator.clipboard as Clipboard | undefined;
  if (!clipboard) throw new Error(`This browser can't ${verb} the clipboard here.`);
  try {
    return await use(clipboard);
  } catch (error) {
    const reason = (error as Error | undefined)?.message;
    throw new Error(`Couldn't ${verb} the clipboard${reason ? `: ${reason}` : "."}`, {
      cause: error,
    });
  }
}

export const readClipboard = () => attempt("read", (clipboard) => clipboard.readText());

export const writeClipboard = (text: string) =>
  attempt("change", (clipboard) => clipboard.writeText(text));
