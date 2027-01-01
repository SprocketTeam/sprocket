import type { DialogOptions } from "@sprocket/lang";
import { createRequest } from "./requests.ts";

export interface ExtensionDialogRequest {
  extension: string;
  source: string;
  dialog: DialogOptions;
  resolve(action: string | undefined): void;
}

/** One at a time: a new dialog dismisses the one showing. */
export const extensionDialog = createRequest<ExtensionDialogRequest | null>(null);

export function showExtensionDialog(extension: string, source: string, dialog: DialogOptions) {
  extensionDialog.get()?.resolve(undefined);
  return new Promise<string | undefined>((resolve) =>
    extensionDialog.set({ extension, source, dialog, resolve }),
  );
}

export function closeExtensionDialog(action?: string) {
  const current = extensionDialog.get();
  if (!current) return;
  extensionDialog.set(null);
  current.resolve(action);
}

export function clearExtensionDialogs(extension: string) {
  if (extensionDialog.get()?.extension === extension) closeExtensionDialog();
}
