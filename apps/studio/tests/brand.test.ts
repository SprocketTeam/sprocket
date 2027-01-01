import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { DOMAIN, ORIGINS } from "@sprocket/course";
import { expect, test } from "vite-plus/test";

const root = fileURLToPath(new URL("../../../", import.meta.url));

// Read before Vite runs, or by an app with nothing from `packages/course`: a fork changes these too.
const OWN_CONFIG = [
  /^packages\/course\/src\/brand\.ts$/,
  /^apps\/\w+\/void\.config\.ts$/,
  /^apps\/rooms\/src\/studio\.ts$/,
  /^apps\/desktop\/src-tauri\/src\/lib\.rs$/,
];

test("a Sprocket domain is only written in the configuration", () => {
  const files = execFileSync("git", ["ls-files", "-co", "--exclude-standard", "apps", "packages"], {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 1e8,
  })
    .split("\n")
    .filter((path) => /\.(tsx?|html|css|rs)$/.test(path))
    .filter((path) => !/(^|\/)(tests|e2e|content)\//.test(path))
    .filter((path) => !OWN_CONFIG.some((allowed) => allowed.test(path)));
  expect(files.length).toBeGreaterThan(500);
  const written = files.flatMap((path) => {
    let text: string;
    try {
      text = readFileSync(root + path, "utf8");
    } catch {
      return []; // Deleted, and not committed yet.
    }
    return text.split("\n").flatMap((line, i) => {
      // Comments may name it.
      if (/^\s*(\/\/|\*|\/\*)/.test(line)) return [];
      return line.includes("sprocket.ethen.net") ? [`${path}:${i + 1}`] : [];
    });
  });
  expect(written).toEqual([]);
});

test("the apps are the domain and its subdomains unless they're set", () => {
  expect(ORIGINS).toEqual({
    site: `https://${DOMAIN}`,
    studio: `https://studio.${DOMAIN}`,
    docs: `https://docs.${DOMAIN}`,
  });
});

test("links between the apps are only built in packages/course", () => {
  // An exported project isn't on any of Sprocket's sites, so it names the real one.
  const allowed = ["packages/course/", "apps/studio/src/project/export/", "apps/studio/tests/"];
  const files = execFileSync(
    "git",
    ["grep", "-lE", "ORIGINS\\.(site|studio|docs)|siblingUrl", "--", "apps", "packages"],
    { cwd: root, encoding: "utf8" },
  )
    .split("\n")
    .filter((path) => path && !allowed.some((start) => path.startsWith(start)));
  expect(files).toEqual([]);
});
