import { defineConfig } from "vite-plus";

export default defineConfig({
  // One file to download and run with Node, served by the docs.
  pack: {
    entry: { "rooms-server": "src/cli.ts" },
    outDir: "../../apps/docs/public",
    clean: false,
    platform: "node",
    dts: false,
    minify: true,
    banner:
      "/* Sprocket rooms server. MIT license. Includes ws (c) Einar Otto Stangvik and contributors, and zod (c) Colin McDonnell, both MIT. */",
    deps: { alwaysBundle: ["ws", "zod"], onlyBundle: ["ws", "zod"] },
  },
});
