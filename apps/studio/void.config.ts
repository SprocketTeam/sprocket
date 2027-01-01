import { defineConfig } from "void/config";

export default defineConfig({
  cloudflare: {
    main: "./src/server.ts",
    // `void deploy` never uploads a `_headers` file, so the Worker sends the files other origins load:
    // templates' (`/api/templates/assets`), and the examples here.
    assets: { binding: "ASSETS", run_worker_first: ["/examples/*"] },
    routes: [{ pattern: "studio.sprocket.ethen.net", custom_domain: true }],
    workers_dev: false,
    preview_urls: false,
    observability: { enabled: true },
  },
  worker: {
    compatibility_date: "2026-02-24",
  },
});
