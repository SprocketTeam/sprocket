import { writeFileSync } from "node:fs";
import { plugin } from "./player.ts";
import { exportedHtml } from "./src/project/exportHtml.ts";
import { sampleProject } from "./src/project/sample.ts";
// Vite types the hook as a function or an object; this plugin always uses the function.
const p = plugin({}) as unknown as { load(id: string): Promise<string> };
const code = await p.load("\0virtual:sprocket-player");
const player = JSON.parse(code.replace(/^export default /, ""));
console.log(
  "js",
  player.js.length,
  "css",
  player.css.length,
  "jsxDEV",
  player.js.includes("jsxDEV"),
);
writeFileSync(
  "/private/tmp/claude-501/-Users-ethen-Documents-Code-ethendotapp-sprocket/a72b3680-b37a-4994-bb6d-078955e9e79e/scratchpad/sample.html",
  exportedHtml(sampleProject(), {}, player),
);
