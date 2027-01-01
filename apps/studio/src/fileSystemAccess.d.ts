// File System Access API pieces that lib.dom lacks (Chromium browsers only).
interface FilePickerOptions {
  suggestedName?: string;
  types?: { description?: string; accept: Record<string, string[]> }[];
  excludeAcceptAllOption?: boolean;
}

interface FileSystemFileHandle {
  queryPermission?(descriptor?: { mode?: "read" | "readwrite" }): Promise<PermissionState>;
  requestPermission?(descriptor?: { mode?: "read" | "readwrite" }): Promise<PermissionState>;
}

// eslint-disable-next-line no-var
declare var showSaveFilePicker:
  | ((options?: FilePickerOptions) => Promise<FileSystemFileHandle>)
  | undefined;
// eslint-disable-next-line no-var
declare var showOpenFilePicker:
  | ((options?: FilePickerOptions) => Promise<FileSystemFileHandle[]>)
  | undefined;
