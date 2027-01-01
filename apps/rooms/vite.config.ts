import { voidPlugin } from "void";
import { defineConfig, lazyPlugins } from "vite-plus";
import { ownSafety } from "@sprocket/safety/vite";
import { roomAlarms } from "./alarm.ts";

// Any free Worker debugger port: dev servers started together don't race for 9229.
process.env.VOID_INSPECTOR_PORT ??= "0";

export default defineConfig({
  server: { port: 3003, strictPort: true },
  plugins: lazyPlugins(() => (process.env.VITEST ? [] : [ownSafety(), voidPlugin(), roomAlarms()])),
});
