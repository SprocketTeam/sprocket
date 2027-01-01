import { serveTemplates } from "../../scripts/templates/serve.ts";
import tailwindcss from "@tailwindcss/vite";
import { devtools } from "@tanstack/devtools-vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { voidPlugin } from "void";
import { execSync } from "node:child_process";
import { rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { configDefaults, defineConfig, lazyPlugins, type Plugin } from "vite-plus";
import { hasLessons, lessonsDir } from "../../scripts/lessons/find.ts";
import { plugin as player } from "./player.ts";
import { updates } from "@sprocket/devtools/vite";
import { bundleAnalyzerPlugin } from "vite/rolldown/experimental";
import { ownSafety } from "@sprocket/safety/vite";
import { fittedCn } from "@sprocket/ui/vite";
import pkg from "./package.json" with { type: "json" };

// Any free Worker debugger port: dev servers started together don't race for 9229, and a restart keeps its port.
process.env.VOID_INSPECTOR_PORT ??= "0";

function commit() {
  const fromEnv = process.env.SPROCKET_COMMIT ?? process.env.CF_PAGES_COMMIT_SHA;
  if (fromEnv) return fromEnv.slice(0, 7);
  try {
    return execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] })
      .toString()
      .trim();
  } catch {
    return "";
  }
}

// Cloudflare's plugin emits `?url` files into the Worker too, and a Worker can't bundle audio.
// The client build already serves them.
const workerSkipsAssets: Plugin = {
  name: "sprocket:worker-skips-assets",
  configEnvironment(name, config) {
    if (name === "ssr" && config.build) config.build.emitAssets = false;
  },
};

// Only a server reads `_headers`.
const desktopSkipsHeaders: Plugin = {
  name: "sprocket:desktop-skips-headers",
  apply: "build",
  closeBundle() {
    rmSync(fileURLToPath(new URL("./dist/desktop/client/_headers", import.meta.url)), {
      force: true,
    });
  },
};

// Anyone who can reach the agent bridge can use the studio as the person signed in, so it can't ship.
export const noAgentBridge: Plugin = {
  name: "sprocket:no-agent-bridge",
  apply: "build",
  moduleParsed({ id }) {
    if (/@ui-sdk[/\\](core|react)[/\\].*[/\\]agent\.js|devtools[/\\]agent\.ts/.test(id))
      this.error(`${id} is only for development, and this build has it.`);
  },
};

const GENERATORS = /^blockly\/(dart|javascript|lua|php|python)$/;
const NO_GENERATOR = "\0sprocket:no-generator";

/** Blockly's color and text fields import every code generator, for blocks that we don't install. */
const noBlocklyGenerators: Plugin = {
  name: "sprocket:no-blockly-generators",
  apply: "build",
  enforce: "pre",
  resolveId: (id) => (GENERATORS.test(id) ? NO_GENERATOR : undefined),
  load: (id) => (id === NO_GENERATOR ? "export {};" : undefined),
};

export default defineConfig(({ mode }) => {
  // The desktop app (`--mode desktop`) loads a static SPA, so it skips Void's Worker build.
  // Prerendering reloads this config without the mode, so the env var carries it over.
  if (mode === "desktop") process.env.SPROCKET_DESKTOP = "1";
  const desktop = !!process.env.SPROCKET_DESKTOP;
  const define = {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __APP_COMMIT__: JSON.stringify(commit()),
  };
  return {
    build: {
      ...(desktop && { outDir: "dist/desktop" }),
      // Some of these imports only break a cycle, and others split the browser's build but not the Worker's.
      rolldownOptions: { checks: { ineffectiveDynamicImport: false } },
    },
    ...(desktop && {
      // Prerender the shell the way Void's Worker would load it, without Node-only builds.
      ssr: {
        noExternal: true,
        resolve: { conditions: ["workerd", "worker", "module", "development|production"] },
      },
    }),
    environments: {
      // The editor loads as a whole behind its loading screen; Blockly alone is over 1 MB.
      client: { build: { chunkSizeWarningLimit: 3500 } },
    },
    // The cache can't see the lessons, which are outside this repository, so tests always run.
    run: { tasks: { test: { command: "vp test", cache: false } } },
    test: {
      // Every package is tested at once before a deploy, and slow tests take longer then.
      testTimeout: 30_000,
      // Tests make things fail on purpose, so only a failed test shows what it printed.
      silent: "passed-only",
      setupFiles: ["./tests/setup.ts"],
      // The lessons' own tests are in their private repository, because they have the answers.
      include: [
        ...configDefaults.include,
        ...(hasLessons ? [`${lessonsDir}/tests/**/*.test.ts`] : []),
      ],
      alias: { "@studio": fileURLToPath(new URL(".", import.meta.url)).replace(/\/$/, "") },
    },
    server: { port: 3001, strictPort: true },
    resolve: {
      tsconfigPaths: true,
      // The lessons are outside this repository and must use its packages.
      dedupe: ["@sprocket/lang", "@sprocket/course"],
      // No Worker in the desktop app; the account routes are never called there.
      ...(desktop && {
        alias: {
          "cloudflare:workers": fileURLToPath(
            new URL("./src/account/noWorker.ts", import.meta.url),
          ),
        },
      }),
    },
    define,
    // voidPlugin must come before the framework plugin.
    plugins: lazyPlugins(() =>
      process.env.VITEST
        ? [ownSafety()]
        : [
            ownSafety(),
            player(define),
            updates(),
            devtools(),
            // Before Void, whose Worker answers every other request.
            serveTemplates(),
            !desktop && voidPlugin(),
            !desktop && workerSkipsAssets,
            desktop && desktopSkipsHeaders,
            noAgentBridge,
            noBlocklyGenerators,
            // `ANALYZE=1 vp build` writes what each chunk holds to bundle.md, for the client only.
            !!process.env.ANALYZE &&
              Object.assign(bundleAnalyzerPlugin({ fileName: "bundle.md", format: "md" }), {
                applyToEnvironment: ({ name }: { name: string }) => name === "client",
              }),
            tailwindcss(),
            fittedCn("studio"),
            tanstackStart(
              desktop ? { spa: { enabled: true, prerender: { outputPath: "/index.html" } } } : {},
            ),
            react({ compiler: true }),
          ],
    ),
  };
});
