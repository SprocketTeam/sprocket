import { fileURLToPath } from "node:url";
import { build } from "cn/build";
import type { Plugin } from "vite-plus";

const FITTED = "\0sprocket:cn";
const REPO = fileURLToPath(new URL("../../../", import.meta.url));

/**
 * Production builds get `cn` with merge tables for only the class groups we use, about 1.3 KB less
 * compressed. Development keeps the full ones. It merges the same either way, except for a class
 * name that's put together in code, which Tailwind doesn't find either.
 */
export function fittedCn(app: string): Plugin {
  let source: Promise<string> | undefined;
  const fit = async () => {
    const { source: tables, warnings } = await build({
      cwd: REPO,
      content: [app, "ui", "devtools"].map(
        (name) => `${name === app ? "apps" : "packages"}/${name}/src/**/*.{ts,tsx}`,
      ),
      out: `node_modules/.cache/sprocket-cn/${app}.mjs`,
      // Theme names from our CSS would merge differently here than in development.
      css: false,
    });
    for (const warning of warnings) console.warn(`cn: ${warning}`);
    return tables;
  };
  return {
    name: "sprocket:fitted-cn",
    apply: "build",
    enforce: "pre",
    resolveId(id) {
      if (id === "cn") return FITTED;
      if (id === `${FITTED}-tables`) return id;
    },
    async load(id) {
      if (id === FITTED)
        return `import { createCn } from ${JSON.stringify(fileURLToPath(import.meta.resolve("cn/engine")))};
import tables from ${JSON.stringify(`${FITTED}-tables`)};
export const cn = createCn(tables);`;
      if (id === `${FITTED}-tables`) return (source ??= fit());
    },
  };
}
