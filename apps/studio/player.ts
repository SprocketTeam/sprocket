import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { fittedCn } from "@sprocket/ui/vite";
import { build, type Plugin, type ViteDevServer } from "vite";

const ID = "virtual:sprocket-player";
const RESOLVED = `\0${ID}`;
// What only the Scene view shows: a player never edits.
const EDIT =
  /[/\\]editor[/\\]scene[/\\]node2d[/\\](Gizmo|CameraOverlay|gesture)\.tsx?$|[/\\]hooks[/\\]use-canvas-drags\.ts$/;
const UNAVAILABLE = "\0sprocket-player-unavailable";
// What reads and prints scripts as text.
const CODE =
  /[/\\]packages[/\\]lang[/\\]src[/\\](typescript[/\\](parse|print|reformat)|python[/\\]print)\.ts$/;

// "Export as HTML" inlines this: the player entry (src/player) built as one script and one stylesheet.
async function buildPlayer(define: Record<string, string>) {
  const result = await build({
    configFile: false,
    root: import.meta.dirname,
    logLevel: "warn",
    resolve: {
      tsconfigPaths: true,
      alias: [
        {
          find: /^@tanstack\/react-start(\/server)?$/,
          replacement: `${import.meta.dirname}/src/player/startStub.ts`,
        },
      ],
    },
    define: {
      ...define,
      "process.env.NODE_ENV": '"production"',
      "import.meta.env.SPROCKET_PLAYER": "true",
    },
    plugins: [
      // The dev server's NODE_ENV would give it development JSX next to production React.
      {
        name: "sprocket-player-production",
        enforce: "pre",
        configResolved: (config) => void Object.assign(config, { isProduction: true }),
      },
      tailwindcss(),
      fittedCn("studio"),
      react({ compiler: true }),
      // The editor code the player shares reaches Export as HTML, which a player never runs.
      {
        name: "sprocket-player-stub",
        resolveId: (id) => (id === ID ? RESOLVED : undefined),
        load: (id) => (id === RESOLVED ? 'export default { js: "", css: "" }' : undefined),
      },
      // The templates' sounds reach the page with its other assets, so the script doesn't carry
      // them too (several MB of music).
      {
        name: "sprocket-player-no-template-sounds",
        enforce: "pre",
        load: (id) =>
          /[/\\]templateSounds[/\\][^/\\]+\?url$/.test(id) ? 'export default ""' : undefined,
      },
      {
        name: "sprocket-player-no-code-or-edit",
        enforce: "pre",
        async resolveId(id, importer, options) {
          const found = await this.resolve(id, importer, { ...options, skipSelf: true });
          if (!found) return undefined;
          if (CODE.test(found.id)) return `${import.meta.dirname}/src/player/noCode.ts`;
          if (EDIT.test(found.id)) return `${import.meta.dirname}/src/player/noEdit.ts`;
          return undefined;
        },
      },
      // Every lazy import it reaches is editor- or desktop-only (git, Tauri, the TypeScript compiler).
      {
        name: "sprocket-player-no-lazy",
        resolveDynamicImport: () => UNAVAILABLE,
        load: (id) =>
          id === UNAVAILABLE
            ? 'throw new Error("This isn\'t part of an exported page.");'
            : undefined,
      },
    ],
    build: {
      write: false,
      minify: true,
      assetsInlineLimit: Number.MAX_SAFE_INTEGER,
      lib: {
        entry: "src/player/main.tsx",
        formats: ["iife"],
        name: "SprocketPlayer",
        cssFileName: "player",
      },
    },
  });
  // Without `watch`, a build gives its output (one per format), not a watcher.
  const outputs = (Array.isArray(result) ? result : [result]).flatMap((r) =>
    "output" in r ? r.output : [],
  );
  const chunk = outputs.find((o) => o.type === "chunk");
  const js = chunk?.type === "chunk" ? chunk.code : "";
  const sheet = outputs.find((o) => o.fileName.endsWith(".css"));
  const css = sheet?.type === "asset" ? sheet.source : undefined;
  const text = typeof css === "string" ? css : new TextDecoder().decode(css);
  // Only the latin subsets (U+0000-00FF); the other scripts' fonts are most of the stylesheet.
  const latin = text.replace(/@font-face\{[^}]*\}/g, (face) =>
    face.includes("unicode-range:U+??,") ? face : "",
  );
  return { js, css: latin };
}

export function plugin(define: Record<string, string>): Plugin {
  let built: ReturnType<typeof buildPlayer> | undefined;
  let server: ViteDevServer | undefined;
  // A page exported while developing plays on the local rooms server.
  const player = () =>
    (built ??= buildPlayer({
      ...define,
      ...(server && { "import.meta.env.VITE_ROOMS_URL": '"ws://localhost:3003"' }),
    }));
  return {
    name: "sprocket-player",
    configureServer(s) {
      server = s;
      s.middlewares.use((req, res, next) => {
        const path = req.url?.split("?")[0] ?? "";
        // An embed's page has no origin, which the dev server's own CORS rule leaves out.
        if (path.startsWith("/templates/")) res.setHeader("Access-Control-Allow-Origin", "*");
        const kind = /^\/embed\/player\.(js|css)$/.exec(path)?.[1] as "js" | "css" | undefined;
        if (!kind) return next();
        player().then((built) => {
          res.setHeader("Content-Type", kind === "js" ? "text/javascript" : "text/css");
          res.setHeader("Cache-Control", "no-store");
          res.end(built[kind]);
        }, next);
      });
    },
    // The same player as files, for `/embed` (src/routes/embed.ts).
    async generateBundle() {
      if (this.environment.name !== "client") return;
      const { js, css } = await player();
      this.emitFile({ type: "asset", fileName: "embed/player.js", source: js });
      this.emitFile({ type: "asset", fileName: "embed/player.css", source: css });
    },
    // In dev, the next export builds again after an edit (after a reload, since the page keeps the old import).
    watchChange(id) {
      if (!built || id.includes("/node_modules/")) return;
      built = undefined;
      const module = server?.moduleGraph.getModuleById(RESOLVED);
      if (module) server?.moduleGraph.invalidateModule(module);
    },
    resolveId: (id) => (id === ID ? RESOLVED : undefined),
    async load(id) {
      if (id !== RESOLVED) return;
      return `export default ${JSON.stringify(await player())}`;
    },
  };
}
