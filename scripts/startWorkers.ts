import { existsSync, readdirSync, readFileSync } from "node:fs";
import { extname } from "node:path";
import { fileURLToPath } from "node:url";
import { styleText } from "node:util";
import { Miniflare } from "miniflare";

// Starts each built app in workerd, the runtime that Cloudflare uses. Cloudflare refuses code that
// can't start, and a deploy finds that out only after its database changed. Run it after the builds.

interface Built {
  main: string;
  compatibility_date: string;
  compatibility_flags?: string[];
}

const TYPES: Record<string, "esm" | "wasm"> = { ".js": "esm", ".mjs": "esm", ".wasm": "wasm" };

const apps = process.argv.slice(2);

/** Why it can't start, or nothing. It has no bindings here, because starting can't use one. */
async function problemWith(app: string): Promise<string | undefined> {
  const dir = ["server", "ssr"]
    .map((name) => new URL(`../apps/${app}/dist/${name}/`, import.meta.url))
    .find((folder) => existsSync(new URL("wrangler.json", folder)));
  if (!dir) return "It isn't built.";
  const config = new URL("wrangler.json", dir);
  const built = JSON.parse(readFileSync(config, "utf8")) as Built;
  const modules = Object.fromEntries(
    readdirSync(dir, { recursive: true, encoding: "utf8" }).flatMap((file) => {
      const type = TYPES[extname(file)];
      return type ? [[file, { type, contents: readFileSync(new URL(file, dir)) }]] : [];
    }),
  );
  const errors: string[] = [];
  const worker = new Miniflare({
    handleStructuredLogs: ({ level, message }) => void (level === "error" && errors.push(message)),
    workers: [
      {
        config: {
          name: app,
          compatibilityDate: built.compatibility_date,
          compatibilityFlags: built.compatibility_flags,
          manifest: { mainModule: built.main, modulesRoot: fileURLToPath(dir), modules },
        },
      },
    ],
  });
  try {
    await worker.ready;
    return undefined;
  } catch (error) {
    return errors.join("\n").trim() || String(error);
  } finally {
    await worker.dispose().catch(() => {});
  }
}

const found = await Promise.all(
  (apps.length ? apps : ["rooms", "studio", "site", "docs"]).map(async (app) => ({
    app,
    problem: await problemWith(app),
  })),
);
for (const { app, problem } of found)
  if (problem) console.error(`${styleText("red", `${app} can't start.`)}\n${problem}\n`);
  else console.log(`${app} starts.`);
if (found.some(({ problem }) => problem)) process.exit(1);
