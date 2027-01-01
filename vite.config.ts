import { configDefaults, defineConfig } from "vite-plus";

// One place to import each from, so it can change there.
const CLASS_NAMES = ["cn", "clsx", "classnames", "tailwind-merge"].map((name) => ({
  name,
  message: "Import `cn` from @sprocket/ui/lib/utils.",
}));
const PRIMITIVES = {
  // `shortcuts` has no wrapper.
  group: ["@ui-sdk/react", "@ui-sdk/react/*", "!@ui-sdk/react/shortcuts"],
  message: "Import the component from @sprocket/ui/chrome.",
};

export default defineConfig({
  staged: {
    "*": "vp check --fix",
  },
  test: { exclude: [...configDefaults.exclude, ".vault/**"] },
  fmt: {
    ignorePatterns: [
      ".vault/**",
      ".claude/**",
      "**/routeTree.gen.ts",
      "**/.void-wrangler.jsonc",
      "**/void.lock.json",
      // Formatting reads a blank line inside a Playground's code as Markdown and rewrites the code.
      "apps/docs/content/**/*.mdx",
      "apps/docs/public/rooms-server.mjs",
    ],
  },
  lint: {
    ignorePatterns: [
      ".vault/**",
      ".claude/**",
      "**/routeTree.gen.ts",
      "apps/docs/public/rooms-server.mjs",
    ],
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
    rules: {
      "vite-plus/prefer-vite-plus-imports": "error",
      // `void` also makes a one-line function return nothing.
      "typescript/no-meaningless-void-operator": "off",
      "no-restricted-imports": ["error", { paths: CLASS_NAMES, patterns: [PRIMITIVES] }],
    },
    overrides: [
      {
        files: ["packages/ui/src/**"],
        rules: { "no-restricted-imports": ["error", { paths: CLASS_NAMES }] },
      },
      {
        files: ["packages/ui/src/lib/utils.ts"],
        rules: { "no-restricted-imports": "off" },
      },
      {
        files: ["apps/studio/src/**/*.tsx"],
        plugins: ["react"],
        rules: { "react/only-export-components": "error" },
      },
      // TanStack Router splits a route's components out of its file and reloads routes itself.
      {
        files: ["apps/studio/src/routes/**/*.tsx"],
        plugins: ["react"],
        rules: { "react/only-export-components": "off" },
      },
    ],
    options: { typeAware: true, typeCheck: true },
  },
  run: {
    cache: true,
    tasks: {
      dev: {
        command: "vpx scripts/dev.ts lang site studio docs rooms",
        dependsOn: ["@sprocket/lang#build"],
        cache: false,
      },
      // Ships production, and rolls it back when an app fails (scripts/deploy.ts).
      deploy: {
        command: "vpx scripts/deploy.ts",
        dependsOn: ["@sprocket/lang#build"],
        cache: false,
      },
      // Deploys `nightly`, then tags it and moves `main` to it (scripts/release.ts).
      release: { command: "vpx scripts/release.ts", cache: false },
      // Sets the version in every app and package (scripts/version.ts).
      version: { command: "vpx scripts/version.ts", cache: false },
      // Writes the lessons from the private repository beside this one into the studio's database.
      "lessons:local": { command: "vpx scripts/lessons/publish.ts", cache: false },
      "lessons:remote": { command: "vpx scripts/lessons/publish.ts --remote", cache: false },
      // Packs the templates and puts them in the studio's storage in production.
      "templates:remote": { command: "vpx scripts/templates/publish.ts", cache: false },
      // Copies the shared values from each app's .env to production (scripts/secrets.ts).
      secrets: { command: "vpx scripts/secrets.ts", cache: false },
      // dev plus the desktop app (needs Rust; builds it the first time).
      appdev: {
        command: "vpx scripts/dev.ts lang site studio rooms desktop",
        dependsOn: ["@sprocket/lang#build"],
        cache: false,
      },
    },
  },
});
