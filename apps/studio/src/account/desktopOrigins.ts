// The bundled desktop app's page: `tauri://localhost` on macOS and Linux, `http(s)://tauri.localhost` on Windows.
export const DESKTOP_ORIGINS = [
  "tauri://localhost",
  "http://tauri.localhost",
  "https://tauri.localhost",
];

export const isDesktopOrigin = (origin: string | null) =>
  !!origin && DESKTOP_ORIGINS.includes(origin);
