import type { Plugin } from "vite-plus";
import { runnerImport } from "vite-plus";

/** In development, packs a template when it's asked for, so a change to its code is there at once. */
export function serveTemplates(): Plugin {
  return {
    name: "sprocket:templates",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = decodeURIComponent(req.url?.split("?")[0] ?? "");
        const asset = /^\/api\/templates\/assets\/([\w.-]+)$/.exec(path)?.[1];
        const template = /^\/api\/templates\/([\w-]+)\.sprocket$/.exec(path)?.[1];
        if (!asset && !template) return next();
        const answer = async () => {
          const { module } = await runnerImport<typeof import("./pack.ts")>(
            new URL("./pack.ts", import.meta.url).pathname,
            { configFile: false, logLevel: "error", resolve: { tsconfigPaths: true } },
          );
          const file = await (asset
            ? module.templateAssetFile(asset)
            : module.packTemplate(template!));
          res.setHeader("Access-Control-Allow-Origin", "*");
          res.setHeader("Cache-Control", "no-store");
          if (!file) {
            res.statusCode = 404;
            return res.end("No such template.");
          }
          res.setHeader("Content-Type", file.type);
          res.end(file.bytes);
        };
        answer().catch(next);
      });
    },
  };
}
