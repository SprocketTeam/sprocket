import { readdirSync, readFileSync, writeFileSync } from "node:fs";

// `vp run version 1.0.0-beta.1` sets the version everywhere. The root package.json is the one to read.

const root = new URL("../", import.meta.url);
const SEMVER = /^\d+\.\d+\.\d+(?:-(?:alpha|beta|rc)\.\d+)?$/;

const read = (path: string) => readFileSync(new URL(path, root), "utf8");
const json = /("version":\s*")[^"]*(")/;
const toml = /(^version = ")[^"]*(")/m;

const packages = ["apps", "packages"].flatMap((folder) =>
  readdirSync(new URL(folder, root), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map(({ name }) => `${folder}/${name}/package.json`),
);
const TAURI = "apps/desktop/src-tauri";
const files: [path: string, version: RegExp][] = [
  ["package.json", json],
  ...packages.map((path): [string, RegExp] => [path, json]),
  [`${TAURI}/tauri.conf.json`, json],
  [`${TAURI}/Cargo.toml`, toml],
  [`${TAURI}/Cargo.lock`, /(name = "sprocket"\nversion = ")[^"]*(")/],
];

const version = process.argv[2];
if (!version) {
  console.log(json.exec(read("package.json"))?.[0]);
} else if (!SEMVER.test(version)) {
  console.error(`${version} isn't a version like 1.0.0 or 1.0.0-beta.1.`);
  process.exitCode = 1;
} else {
  // Everything is read first, so a file without a version stops it before anything changes.
  const next = files.map(([path, pattern]) => {
    const text = read(path);
    if (!pattern.test(text)) throw new Error(`${path} has no version.`);
    return [path, text.replace(pattern, `$1${version}$2`)] as const;
  });
  for (const [path, text] of next) writeFileSync(new URL(path, root), text);
  console.log(`Sprocket is ${version} in ${next.length} files.`);
}
