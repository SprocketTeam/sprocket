import { defineConfig } from "void/config";

export default defineConfig({
  cloudflare: {
    routes: [{ pattern: "docs.sprocket.ethen.net", custom_domain: true }],
    workers_dev: false,
    preview_urls: false,
  },
  worker: {
    compatibility_date: "2026-02-24",
  },
});
