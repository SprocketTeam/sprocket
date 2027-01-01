import { defineConfig } from "void/config";

// `vp dev` has no local model and would need a Cloudflare sign-in to start (ADR 0086).
const withModel =
  ["build", "deploy"].includes(process.argv[2] ?? "") || process.env.AI_IN_DEV === "true";

export default defineConfig({
  inference: { bindings: { ai: withModel } },
  cloudflare: {
    main: "./src/server.ts",
    routes: [
      { pattern: "sprocket.ethen.net", custom_domain: true },
      { pattern: "forum.sprocket.ethen.net", custom_domain: true },
    ],
    workers_dev: false,
    preview_urls: false,
    observability: { enabled: true },
    compatibility_date: "2026-02-24",
    // Better Auth's single sign-on needs Node's crypto.
    compatibility_flags: ["nodejs_compat"],
  },
});
