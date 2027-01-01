import { spawnSync } from "node:child_process";
import { styleText } from "node:util";
import { notesFor } from "./changelog.ts";

// `vp run release 1.0.0-beta.1` ships what is on `nightly`. Production goes first, and only then does
// GitHub get the version: `main` is always what is live, and a push never deploys.
//   --dry-run only looks at whether it could start

const root = new URL("../", import.meta.url);
const [version] = process.argv.slice(2).filter((arg) => !arg.startsWith("--"));
const dryRun = process.argv.includes("--dry-run");

function stop(why: string): never {
  console.error(`\n${styleText("red", why)}`);
  process.exit(1);
}
const read = (...args: string[]) => {
  const { status, stdout, stderr } = spawnSync("git", args, { cwd: root, encoding: "utf8" });
  return status === 0 ? stdout.trim() : stop(stderr.trim() || `git ${args[0]} failed.`);
};
const run = (command: string, ...args: string[]) => {
  console.log(`\n${styleText("bold", [command, ...args].join(" "))}`);
  return spawnSync(command, args, { cwd: root, stdio: "inherit" }).status === 0;
};

if (!version || !/^\d+\.\d+\.\d+(?:-(?:alpha|beta|rc)\.\d+)?$/.test(version))
  stop("Say which version: vp run release 1.0.0-beta.1");
if (read("branch", "--show-current") !== "nightly") stop("Releases start from nightly.");
if (read("status", "--porcelain")) stop("Commit or undo your changes first.");
read("fetch", "--quiet", "--tags", "origin");
if (read("rev-parse", "HEAD") !== read("rev-parse", "origin/nightly"))
  stop("nightly isn't the same as on GitHub. Push or pull first.");
if (read("tag", "--list", `v${version}`)) stop(`v${version} is already released.`);
if (spawnSync("git", ["merge-base", "--is-ancestor", "origin/main", "HEAD"], { cwd: root }).status)
  stop("main has something that nightly doesn't. Merge it into nightly first.");
const notes = notesFor(version);
if (!notes) stop(`CHANGELOG.md in the private repository says nothing about ${version}.`);
if (dryRun) {
  console.log(`Ready to release ${version}.`);
  process.exit(0);
}

if (!run("vpx", "scripts/version.ts", version)) stop("The version wasn't set.");
if (read("status", "--porcelain") && !run("git", "commit", "-am", `Release ${version}`))
  stop("The version wasn't committed.");
if (!run("vp", "run", "deploy"))
  stop("Nothing was released on GitHub. To undo the version: git reset --keep HEAD~1");
const tag = `v${version}`;
const pushed =
  run("git", "tag", "-a", tag, "-m", `Sprocket ${version}`) &&
  run("git", "push", "--atomic", "origin", "nightly", "nightly:main", tag);
if (!pushed)
  stop(`${version} is live, but GitHub doesn't have it. Push nightly, nightly:main, and ${tag}.`);
const beta = version.includes("-") ? ["--prerelease"] : [];
if (!run("gh", "release", "create", tag, "--title", version, "--notes", notes, ...beta))
  stop(`${version} is live and tagged. Only the GitHub release is missing.`);
