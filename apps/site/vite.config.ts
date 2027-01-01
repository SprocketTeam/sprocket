import tailwindcss from "@tailwindcss/vite";
import { devtools } from "@tanstack/devtools-vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { updates } from "@sprocket/devtools/vite";
import { ownSafety } from "@sprocket/safety/vite";
import { fittedCn } from "@sprocket/ui/vite";
import { voidPlugin } from "void";
import { defineConfig, lazyPlugins, type Plugin } from "vite-plus";

// Any free Worker debugger port: dev servers started together don't race for 9229, and a restart keeps its port.
process.env.VOID_INSPECTOR_PORT ??= "0";

// Single sign-on's SAML libraries are CommonJS and `require` Node's built-ins, which an ES module
// Worker can't do. Each becomes a small ES module that re-exports `node:<name>`.
const BUILTINS = new Set(["crypto", "fs", "path", "stream", "url", "util", "zlib"]);
const PREFIX = "\0sprocket-node:";
const nodeBuiltinsAsModules: Plugin = {
  name: "sprocket:node-builtins-as-modules",
  enforce: "pre",
  resolveId(id) {
    if (this.environment.name === "ssr" && BUILTINS.has(id)) return PREFIX + id;
  },
  load(id) {
    if (!id.startsWith(PREFIX)) return;
    const name = id.slice(PREFIX.length);
    return `import m from "node:${name}";\nexport * from "node:${name}";\nexport default m;`;
  },
  // The build turns those `require`s into `import * as x from "<name>"` before resolveId sees
  // them, and reads `x.default`, which lacks `deprecate` in Cloudflare's runtime (xml-crypto calls it on load).
  renderChunk(code) {
    if (this.environment.name !== "ssr") return;
    const fixed = code.replace(
      /import \* as ([\w$]+) from "(crypto|fs|path|stream|url|util|zlib)";/g,
      (_, local: string, name: string) =>
        `import * as ${local}$ns from "node:${name}";\n` +
        `const ${local} = { ...${local}$ns, default: { ...${local}$ns, ...(${local}$ns.default ?? {})${
          name === "util"
            ? `, deprecate: ${local}$ns.default?.deprecate ?? ${local}$ns.deprecate ?? ((fn) => fn)`
            : ""
        } } };`,
    );
    return fixed === code ? undefined : { code: fixed, map: null };
  },
};

const sprocketUi = [
  "@sprocket/ui > class-variance-authority",
  "@sprocket/ui > cn",
  "@sprocket/ui > @ui-sdk/core",
  "@sprocket/ui > @ui-sdk/react/accordion",
  "@sprocket/ui > @ui-sdk/react/alert-dialog",
  "@sprocket/ui > @ui-sdk/react/async-options",
  "@sprocket/ui > @ui-sdk/react/autocomplete",
  "@sprocket/ui > @ui-sdk/react/avatar",
  "@sprocket/ui > @ui-sdk/react/button",
  "@sprocket/ui > @ui-sdk/react/calendar",
  "@sprocket/ui > @ui-sdk/react/checkbox",
  "@sprocket/ui > @ui-sdk/react/collapsible",
  "@sprocket/ui > @ui-sdk/react/combobox",
  "@sprocket/ui > @ui-sdk/react/date-picker",
  "@sprocket/ui > @ui-sdk/react/dialog",
  "@sprocket/ui > @ui-sdk/react/hover-card",
  "@sprocket/ui > @ui-sdk/react/input",
  "@sprocket/ui > @ui-sdk/react/menu",
  "@sprocket/ui > @ui-sdk/react/meter",
  "@sprocket/ui > @ui-sdk/react/navigation-menu",
  "@sprocket/ui > @ui-sdk/react/otp-input",
  "@sprocket/ui > @ui-sdk/react/pagination",
  "@sprocket/ui > @ui-sdk/react/password-input",
  "@sprocket/ui > @ui-sdk/react/popover",
  "@sprocket/ui > @ui-sdk/react/primitive",
  "@sprocket/ui > @ui-sdk/react/progress",
  "@sprocket/ui > @ui-sdk/react/radio",
  "@sprocket/ui > @ui-sdk/react/select",
  "@sprocket/ui > @ui-sdk/react/separator",
  "@sprocket/ui > @ui-sdk/react/stepper",
  "@sprocket/ui > @ui-sdk/react/switch",
  "@sprocket/ui > @ui-sdk/react/tabs",
  "@sprocket/ui > @ui-sdk/react/timeline",
  "@sprocket/ui > @ui-sdk/react/toggle",
  "@sprocket/ui > @ui-sdk/react/tooltip",
];

export default defineConfig({
  server: { port: 3000, strictPort: true },
  // Tests make things fail on purpose, so only a failed test shows what it printed.
  test: { silent: "passed-only" },
  // A cycle inside TanStack Start, which nothing here can break.
  build: { rolldownOptions: { checks: { ineffectiveChunkOptimization: false } } },
  optimizeDeps: { include: [...sprocketUi, "@tanstack/markdown/react"] },
  environments: {
    // The part that every page loads is over the usual 500 kB.
    client: { build: { chunkSizeWarningLimit: 800 } },
    ssr: {
      optimizeDeps: {
        // Found up front, so the first request doesn't hit a reload mid-render.
        include: [
          ...sprocketUi,
          "@better-auth/oauth-provider",
          "@better-auth/passkey",
          "@better-auth/passkey/client",
          "@better-auth/sso",
          "@better-auth/sso/client",
          "@tanstack/markdown/react",
          "better-auth",
          "better-auth/adapters/drizzle",
          "better-auth/api",
          "better-auth/client/plugins",
          "better-auth/cookies",
          "better-auth/plugins",
          "better-auth/plugins/access",
          "better-auth/plugins/organization/access",
          "better-auth/react",
          "better-auth/tanstack-start",
          "uqr",
        ],
      },
    },
  },
  // voidPlugin must come before the framework plugin.
  plugins: lazyPlugins(() =>
    process.env.VITEST
      ? [ownSafety()]
      : [
          ownSafety(),
          updates(),
          devtools(),
          nodeBuiltinsAsModules,
          voidPlugin(),
          tailwindcss(),
          fittedCn("site"),
          tanstackStart({
            // Pages reach these only inside a server function, which the browser never gets.
            importProtection: {
              behavior: "error",
              client: { files: ["**/src/lib/server/**", "**/db/schema.ts"] },
            },
          }),
          react(),
        ],
  ),
});
