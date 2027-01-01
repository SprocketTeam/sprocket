import { defineConfig } from "vite-plus";

export default defineConfig({
  pack: {
    deps: {
      resolveDepSubpath: true,
    },
    dts: {
      generator: "tsrs",
    },
  },
  run: {
    tasks: {
      dev: { command: "vp pack --watch", cache: false },
    },
  },
});
