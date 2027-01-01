import LICENSE from "../../../../LICENSE?raw";

declare const __APP_VERSION__: string | undefined;
declare const __APP_COMMIT__: string | undefined;

// What the About dialog and the macOS About window both say.

export const VERSION = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "dev";
export const COMMIT = typeof __APP_COMMIT__ === "string" ? __APP_COMMIT__ : "";
export const DESCRIPTION =
  "Make apps, games, and websites with blocks or code. Free and open source.";

export { LICENSE };
export const COPYRIGHT = /^Copyright .+$/m.exec(LICENSE)?.[0] ?? "";

const github = (path: string) => `https://github.com/${path}`;

export const OTHER_LICENSES = [
  { name: "Remix Icon", url: github("Remix-Design/RemixIcon/blob/master/License") },
  { name: "Blockly", url: github("RaspberryPiFoundation/blockly/blob/main/LICENSE") },
  { name: "CodeMirror", url: github("codemirror/view/blob/main/LICENSE") },
  { name: "React", url: github("react/react/blob/main/LICENSE") },
  { name: "TanStack", url: github("TanStack/router/blob/main/LICENSE") },
  { name: "UI SDK", url: github("vercel-labs/ui/blob/main/LICENSE") },
  { name: "shadcn/ui", url: github("shadcn-ui/ui/blob/main/LICENSE.md") },
  { name: "Dockview", url: github("dockview/dockview/blob/master/LICENCE.md") },
  { name: "isomorphic-git", url: github("isomorphic-git/isomorphic-git/blob/main/LICENSE.md") },
  { name: "Geist", url: github("vercel/geist-font/blob/main/LICENSE.txt") },
  { name: "Public Sans", url: github("uswds/public-sans/blob/develop/LICENSE.md") },
  { name: "Tauri", url: github("tauri-apps/tauri/blob/dev/LICENSE-MIT") },
];
