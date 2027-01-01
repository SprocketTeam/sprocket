import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { styleText } from "node:util";
import { ask, attempt } from "./ask.ts";
import { nextVersion, notesFor } from "./changelog.ts";
import { lessonsDir } from "./lessons/find.ts";
import { groupChanges } from "./releaseGroups.ts";

// `vp run release` ships what is on `nightly`, as the newest version in the changelog. It asks about
// changes that aren't committed, in both repositories, and asks once more before anything leaves this
// computer. Production goes first, and only then does GitHub get the version: `main` is always what is
// live, and a push never deploys.
//   vp run release 1.0.1     another version than the changelog's newest
//   --dry-run                only says what it would do

const root = fileURLToPath(new URL("../", import.meta.url));
const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");

function stop(why: string): never {
  console.error(`\n${styleText("red", why)}`);
  process.exit(1);
}
const git = (cwd: string, ...rest: string[]) => {
  const { status, stdout, stderr } = spawnSync("git", rest, { cwd, encoding: "utf8" });
  return status === 0 ? stdout.trimEnd() : stop(stderr.trim() || `git ${rest[0]} failed.`);
};
const isAncestor = (cwd: string, older: string, newer: string) =>
  spawnSync("git", ["merge-base", "--is-ancestor", older, newer], { cwd }).status === 0;
const run = (command: string, ...rest: string[]) => {
  console.log(`\n${styleText("bold", [command, ...rest].join(" "))}`);
  return spawnSync(command, rest, { cwd: root, stdio: "inherit" }).status === 0;
};

function answerTo(question: string): string {
  return (
    ask(question) ?? stop("This asks questions, so run it in a terminal. --dry-run works anywhere.")
  );
}
const agrees = (question: string) => /^y(es)?$/i.test(answerTo(`${question} [y/N]`));

const changesIn = (cwd: string) =>
  git(
    cwd,
    "-c",
    "core.quotePath=false",
    "status",
    "--porcelain",
    "--untracked-files=all",
    "--no-renames",
  )
    .split("\n")
    .filter(Boolean)
    .map((line) => ({ state: line.slice(0, 2).trim(), path: line.slice(3).replace(/^"|"$/g, "") }));

/** Goes through what isn't committed, one part of the repository at a time. */
function commitChanges(name: string, cwd: string) {
  const changes = changesIn(cwd);
  if (!changes.length) return;
  console.log(`\n${name} has ${changes.length} uncommitted or untracked files.`);
  if (dryRun) {
    for (const [area, files] of groupChanges(changes)) console.log(`  ${area}: ${files.length}`);
    return;
  }
  if (!agrees("Commit them?")) stop("Commit or undo your changes first.");
  git(cwd, "reset", "--quiet");
  for (const [area, files] of groupChanges(changes)) {
    console.log(`\n${styleText("bold", area)}`);
    for (const { state, path } of files)
      console.log(`  ${state === "??" ? "new" : state === "D" ? "deleted" : "changed"}  ${path}`);
    const message = answerTo("Commit message (empty to stop):");
    if (!message) stop("Stopped. The commits made so far are kept, and the rest isn't committed.");
    git(cwd, "add", "--all", "--", ...files.map(({ path }) => path));
    const { status } = spawnSync("git", ["commit", "-m", message], { cwd, stdio: "inherit" });
    if (status) stop("That commit failed. The ones before it are kept.");
  }
}

const version = args.find((arg) => !arg.startsWith("--")) ?? nextVersion();
if (!version || !/^\d+\.\d+\.\d+(?:-(?:alpha|beta|rc)\.\d+)?$/.test(version))
  stop("Say which version: vp run release 1.0.1");
if (git(root, "branch", "--show-current") !== "nightly") stop("Releases start from nightly.");
if (git(lessonsDir, "branch", "--show-current") !== "main")
  stop("The private repository isn't on main.");
git(root, "fetch", "--quiet", "--tags", "origin");
git(lessonsDir, "fetch", "--quiet", "origin");
if (git(root, "tag", "--list", `v${version}`))
  stop(`v${version} is already released. Add the next version to CHANGELOG.md.`);
for (const branch of ["origin/nightly", "origin/main"])
  if (!isAncestor(root, branch, "HEAD"))
    stop(`${branch} has commits that nightly doesn't. Merge them into nightly first.`);
if (!isAncestor(lessonsDir, "origin/main", "HEAD"))
  stop("The private repository's main has commits on GitHub that you don't. Pull them first.");
const notes = notesFor(version);
if (!notes) stop(`CHANGELOG.md in the private repository says nothing about ${version}.`);

commitChanges("sprocket", root);
commitChanges("proprietary", lessonsDir);

const ahead = (cwd: string, from: string) => git(cwd, "rev-list", "--count", `${from}..HEAD`);
console.log(`\n${styleText("bold", `Sprocket ${version}`)}\n\n${notes}\n`);
console.log(`sprocket: ${ahead(root, "origin/main")} commits go to main.`);
console.log(`proprietary: ${ahead(lessonsDir, "origin/main")} commits go to main.`);
if (dryRun) {
  console.log(`\nReady to release ${version}. Nothing was changed.`);
  process.exit(0);
}
if (!agrees(`Deploy ${version} to production, push both repositories, and publish the release?`))
  stop("Nothing was deployed or pushed. Your commits are kept.");

/** Takes the release commit back, so fixes go before the one that the next run makes. */
function undoVersion() {
  if (!bumped) return "";
  const undone =
    git(root, "rev-parse", "HEAD") === releaseCommit &&
    spawnSync("git", ["reset", "--quiet", "--keep", "HEAD~1"], { cwd: root }).status === 0;
  return undone
    ? ` The commit "Release ${version}" was undone.`
    : ` The commit "Release ${version}" is still there, because something changed since. Undo it before you commit fixes.`;
}

if (!run("vpx", "scripts/version.ts", version)) stop("The version wasn't set.");
const bumped = changesIn(root).length > 0;
if (bumped && !run("git", "commit", "-am", `Release ${version}`))
  stop("The version wasn't committed.");
const releaseCommit = git(root, "rev-parse", "HEAD");
// Ctrl+C stops the deploy, but not this, so the version is still undone.
const keepGoing = () => {};
process.on("SIGINT", keepGoing);
const deployed = run("vp", "run", "deploy");
process.off("SIGINT", keepGoing);
if (!deployed) stop(`Nothing was released on GitHub.${undoVersion()} To go on, run this again.`);
const tag = `v${version}`;
if (!run("git", "tag", "-a", tag, "-m", `Sprocket ${version}`))
  stop(`${version} is live, but it wasn't tagged. Tag it ${tag}, then push nightly and main.`);
const pushed = await attempt("The push", () =>
  run("git", "push", "--atomic", "origin", "nightly", "nightly:main", tag),
);
if (!pushed)
  stop(`${version} is live, but GitHub doesn't have it. Push nightly, nightly:main, and ${tag}.`);
// `main` here follows the one on GitHub, unless it's checked out in another worktree.
if (!run("git", "fetch", ".", "nightly:main")) console.log("Your local main wasn't moved.");
if (
  !(await attempt(
    "The private repository's push",
    () => run("git", "-C", lessonsDir, "push", "origin", "main"),
    { skip: "You push it later." },
  ))
)
  stop(`${version} is live and on GitHub, but the private repository wasn't pushed.`);
const beta = version.includes("-") ? ["--prerelease"] : [];
if (
  !(await attempt("The GitHub release", () =>
    run("gh", "release", "create", tag, "--title", version, "--notes", notes, ...beta),
  ))
)
  stop(`${version} is live and tagged. Only the GitHub release is missing.`);
console.log(`\n${styleText("green", `Sprocket ${version} is released.`)}`);
