import tailwindcss from "@tailwindcss/vite";
import { devtools } from "@tanstack/devtools-vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { fumadocsMdx } from "fumadocs-mdx/vite";
import { updates } from "@sprocket/devtools/vite";
import { fittedCn } from "@sprocket/ui/vite";
import { voidPlugin } from "void";
import { defineConfig, lazyPlugins } from "vite-plus";
import { plannedPages } from "./planned.ts";

// Any free Worker debugger port: dev servers started together don't race for 9229, and a restart keeps its port.
process.env.VOID_INSPECTOR_PORT ??= "0";

const sprocketUi = [
  "@sprocket/ui > class-variance-authority",
  "@sprocket/ui > cn",
  "@sprocket/ui > @ui-sdk/react/alert-dialog",
  "@sprocket/ui > @ui-sdk/react/button",
  "@sprocket/ui > @ui-sdk/react/menu",
  "@sprocket/ui > @ui-sdk/react/progress",
  "@sprocket/ui > @ui-sdk/react/separator",
  "@sprocket/ui > @ui-sdk/react/tooltip",
  "@sprocket/ui > @ui-sdk/react/primitive",
];

const highlight = [
  "@tanstack/highlight/core",
  "@tanstack/highlight/languages/python",
  "@tanstack/highlight/languages/ts",
  "@tanstack/highlight/theme",
  "@tanstack/highlight/themes/github-dark",
  "@tanstack/highlight/themes/github-light",
];

export default defineConfig({
  server: { port: 3002, strictPort: true },
  resolve: { tsconfigPaths: true },
  // Found only after the first page renders otherwise, which reloads the page (and the Worker
  // mid-request). The ui-sdk ones come through @sprocket/ui.
  optimizeDeps: { include: [...sprocketUi, ...highlight] },
  environments: {
    // The part that every page loads is over the usual 500 kB.
    client: { build: { chunkSizeWarningLimit: 800 } },
    ssr: {
      optimizeDeps: {
        include: [
          "fumadocs-core/source/schema",
          "fumadocs-mdx/runtime/macro",
          "fumadocs-core/server",
          ...sprocketUi,
          ...highlight,
        ],
      },
    },
  },
  // voidPlugin must come before the framework plugin.
  plugins: lazyPlugins(() =>
    process.env.VITEST
      ? []
      : [
          updates(),
          devtools(),
          voidPlugin(),
          plannedPages(),
          fumadocsMdx(),
          tailwindcss(),
          fittedCn("docs"),
          tanstackStart(),
          react(),
        ],
  ),
});
