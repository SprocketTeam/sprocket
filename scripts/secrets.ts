import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

// Copies the values that are the same everywhere from each app's `.env` to production. Only names
// listed here are sent. `--dry-run` shows what it would do and sends nothing.
const SHARED = {
  site: ["STAFF_EMAILS", "RESEND_API_KEY", "AUTH_GITHUB_CLIENT_ID", "AUTH_GITHUB_CLIENT_SECRET"],
  studio: ["GITHUB_APP_CLIENT_ID", "GITHUB_APP_CLIENT_SECRET", "GITHUB_APP_SLUG"],
};

// Never sent, because they differ on purpose.
const SENSITIVE = "sensitive: production has a different one";
const KEPT: Record<string, string> = {
  BETTER_AUTH_SECRET: SENSITIVE,
  GITHUB_APP_TOKEN_KEY: SENSITIVE,
  APPS_SECRET: SENSITIVE,
  MATCHES_SECRET: SENSITIVE,
  BETTER_AUTH_URL: "this computer's address",
  SITE_URL: "this computer's address",
  STUDIO_URL: "this computer's address",
};

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const only = args.filter((arg) => arg !== "--dry-run");
const names = Object.values(SHARED).flat();
const unknown = only.filter((name) => !names.includes(name));
if (unknown.length) {
  for (const name of unknown)
    console.error(`${name} isn't sent: ${KEPT[name] ?? "not on the list"}.`);
  console.error(`The shared ones are ${names.join(", ")}.`);
  process.exit(1);
}

console.warn(
  "Warning: this redeploys production. Cloudflare makes a new version of the live app for each value and deploys it at once, with the code that is live now. Nothing from this computer's code is sent.",
);

let failed = false;
for (const [app, keys] of Object.entries(SHARED)) {
  const asked = only.length ? keys.filter((name) => only.includes(name)) : keys;
  if (!asked.length) continue;
  const cwd = fileURLToPath(new URL(`../apps/${app}/`, import.meta.url));
  const file = `${cwd}.env`;
  console.log(`\n${app} (${file}):`);
  if (!existsSync(file)) {
    console.log("  No .env file, so production keeps its values.");
    continue;
  }
  const values = parseEnv(readFileSync(file, "utf8"));
  for (const name of asked) {
    const value = values[name];
    if (!value) {
      console.log(`  - ${name} skipped (not in .env, so production keeps its value)`);
      continue;
    }
    if (dryRun) {
      console.log(`  → ${name} would be sent`);
      continue;
    }
    const { status } = spawnSync("vp", ["exec", "void", "secret", "put", name], {
      cwd,
      input: value,
      stdio: ["pipe", "ignore", "inherit"],
    });
    if (status !== 0) failed = true;
    console.log(status === 0 ? `  ✓ ${name} is set in production` : `  ✗ ${name} failed`);
  }
  if (only.length) continue;
  for (const name of Object.keys(values))
    if (!keys.includes(name))
      console.log(`  - ${name} skipped (${KEPT[name] ?? "not on the list in scripts/secrets.ts"})`);
}
if (dryRun) console.log("\nNothing was sent.");
process.exit(failed ? 1 : 0);
