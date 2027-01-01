import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// Academy's lessons are in a private repository, `proprietary`, beside this one (ADR 0036).
// Everything here works without it, because most people who have this repository don't have that one.

const root = fileURLToPath(new URL("../../", import.meta.url));

function findLessons() {
  if (process.env.SPROCKET_CONTENT) return process.env.SPROCKET_CONTENT;
  let main = root;
  try {
    main = dirname(
      execFileSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], {
        cwd: root,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      }).trim(),
    );
  } catch {
    // Not a git checkout.
  }
  // Its folder was named `sprocketcontent` before it had more than lessons.
  const beside =
    ["../proprietary", "../sprocketcontent"].map((name) => join(main, name)).find(existsSync) ??
    join(main, "../proprietary");
  // A worktree uses the lessons worktree with the same name, when there is one.
  const paired = join(beside, ".claude/worktrees", basename(root));
  return existsSync(paired) ? paired : beside;
}

export const lessonsDir = findLessons();
export const lessonsIndex = join(lessonsDir, "src/index.ts");
export const hasLessons = existsSync(lessonsIndex);
