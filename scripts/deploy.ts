import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { styleText } from "node:util";
import { attempt } from "./ask.ts";
import { embedProblems } from "./checkEmbed.ts";
import { hasOwnSafety } from "../packages/safety/vite.ts";
import { hasLessons, lessonsDir } from "./lessons/find.ts";

// Ships production. Everything that can fail without touching production runs first. If an app
// then fails to deploy, the ones already shipped go back to the version they had, so production
// never stays half new. When a step fails, it asks whether to try again. In CI it stops instead.

// The rooms server comes before the studio, which calls it. The site's pages read from the studio.
const APPS = ["rooms", "studio", "site", "docs"];
const root = new URL("../", import.meta.url);

const say = (text: string) => console.log(`\n${styleText("bold", text)}`);
const bad = (text: string) => console.error(`\n${styleText("red", text)}`);

const run = (command: string, cwd = root) =>
  spawnSync(command, { cwd, shell: true, stdio: "inherit" }).status === 0;

const STUDIO = "https://studio.sprocket.ethen.net";

/** A new version takes a moment to be live everywhere, so a problem has to stay to count. */
async function embedsWork() {
  let problems: string[] = [];
  for (let attempt = 0; attempt < 4; attempt++) {
    if (attempt) await new Promise((done) => setTimeout(done, 5000));
    problems = await embedProblems(STUDIO);
    if (!problems.length) return true;
  }
  bad(`Embeds are missing files:\n  ${problems.join("\n  ")}`);
  return false;
}

const appDir = (app: string) => new URL(`apps/${app}/`, root);

function liveVersion(app: string): string | undefined {
  const { stdout, stderr } = spawnSync("vp exec void project status", {
    cwd: appDir(app),
    shell: true,
    encoding: "utf8",
  });
  return /([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\s+live\b/.exec(stdout + stderr)?.[1];
}

/** Migrations that Void would refuse, which it only says once other apps are already live. */
function refusedMigrations() {
  const refused: string[] = [];
  for (const app of APPS) {
    const folder = new URL("db/migrations/", appDir(app));
    if (!existsSync(folder)) continue;
    const { stdout, stderr } = spawnSync("vp exec void db status", {
      cwd: appDir(app),
      shell: true,
      encoding: "utf8",
    });
    // The ones production already has were allowed.
    for (const [, name] of (stdout + stderr).matchAll(
      /(\S+\.sql)\s+local:\s+\w+\s+remote:\s+pending/g,
    )) {
      const sql = readFileSync(new URL(name!, folder), "utf8");
      if (sql.includes("void:allow-destructive")) continue;
      const risky = sql
        .replace(/--.*$/gm, "")
        .split(";")
        .some(
          (statement) =>
            /\bDROP\s+(TABLE|COLUMN)\b/i.test(statement) ||
            (/\bDELETE\s+FROM\b|\bUPDATE\b[\s\S]*\bSET\b/i.test(statement) &&
              !/\bWHERE\b/i.test(statement)),
        );
      if (risky) refused.push(`apps/${app}/db/migrations/${name}`);
    }
  }
  return refused;
}

function rollBack(shipped: { app: string; before: string }[]) {
  const stuck: string[] = [];
  for (const { app, before } of shipped.toReversed()) {
    if (liveVersion(app) === before) continue;
    say(`Rolling back ${app} to ${before}`);
    // Void has no option for yes, so this presses y at each of its questions.
    run(
      `(while sleep 1; do printf y; done) | vp exec void project rollback ${before}`,
      appDir(app),
    );
    // It can stop without an error, so look at what is live.
    if (liveVersion(app) !== before) stuck.push(app);
  }
  if (stuck.length)
    bad(
      `Still on the new version: ${stuck.join(", ")}. Cloudflare can't go back past a new Durable Object class. Run \`vp exec void project status\` in its folder.`,
    );
  else say("Production is back on the versions it had. Database migrations stay applied.");
}

if (!hasLessons || !hasOwnSafety) {
  bad(`No lessons or safety checks at ${lessonsDir}. Nothing was deployed.`);
  process.exit(1);
}

const refused = refusedMigrations();
if (refused.length) {
  bad(
    `Void would refuse these migrations. Nothing was deployed. Give each UPDATE and DELETE a WHERE, or add "-- void:allow-destructive" when losing data is meant:\n  ${refused.join("\n  ")}`,
  );
  process.exit(1);
}

const versions: { app: string; before: string }[] = [];
for (const app of APPS) {
  let live: string | undefined;
  const found = await attempt(
    `Reading which version of ${app} is live`,
    () => (live = liveVersion(app)) !== undefined,
  );
  if (!found) {
    bad("Nothing was deployed.");
    process.exit(1);
  }
  versions.push({ app, before: live! });
}

const SHIPS_BROKEN = "What failed goes to production as it is.";
const before: [command: string, skip?: string][] = [
  ["vp check", SHIPS_BROKEN],
  ["vp run -r test", SHIPS_BROKEN],
  // A deploy can't go on without these.
  ["vpr multiplayer#build"],
  ...APPS.map((app): [string] => [`vpr ${app}#build`]),
  ["vpx scripts/startWorkers.ts"],
  // The new studio reads the templates, and the one that is live now keeps its own.
  [
    "vp run templates:remote",
    "New projects can't use the missing templates until you run `vp run templates:remote`.",
  ],
];
for (const [command, skip] of before) {
  const done = await attempt(
    command,
    () => {
      say(command);
      return run(command);
    },
    { skip },
  );
  if (!done) {
    bad("Nothing was deployed.");
    process.exit(1);
  }
}

for (const [i, { app }] of versions.entries()) {
  const shipped = await attempt(
    `Deploying ${app}`,
    async () => {
      say(`Deploying ${app}`);
      if (!run(`vpr ${app}#deploy`)) return false;
      if (app !== "studio") return true;
      say("Checking a live embed");
      return embedsWork();
    },
    // Nothing reads from the docs, so the others stay live without them.
    { stop: app === "docs" ? "Stop. The other apps stay live" : "Roll back every app" },
  );
  if (shipped) continue;
  if (app === "docs") {
    bad("The other apps are live. Run `vpr docs#deploy` to try the docs again.");
    break;
  }
  rollBack(versions.slice(0, i + 1));
  process.exit(1);
}

const lessons = await attempt("Publishing lessons", () => {
  say("Publishing lessons");
  return run("vp run lessons:remote");
});
if (!lessons) {
  bad("The apps are live, but the lessons aren't. Run `vp run lessons:remote` to try again.");
  process.exit(1);
}
say("Deployed.");
