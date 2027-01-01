import { defineConfig } from "void/config";

export default defineConfig({
  cloudflare: {
    routes: [{ pattern: "rooms.sprocket.ethen.net", custom_domain: true }],
    workers_dev: false,
    preview_urls: false,
    observability: { enabled: true },
  },
  worker: {
    compatibility_date: "2026-02-24",
  },
});
