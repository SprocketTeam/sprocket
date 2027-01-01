import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { lessonKey, servedLesson } from "@sprocket/course";
import { LESSON_SCHEMA } from "@sprocket/course/schema";
import { checkValue } from "@sprocket/lang";
import { lessonsDir } from "./find.ts";
import { readLessons } from "./read.ts";

// Writes every ready lesson into the studio's D1 (ADR 0036). `--remote` writes production.
// Versions are content hashes, so publishing twice changes nothing and old versions stay.

const remote = process.argv.includes("--remote");
const studio = fileURLToPath(new URL("../../apps/studio", import.meta.url));
const LESSONS = await readLessons();
if (!LESSONS.length) {
  console.error(`No lessons at ${lessonsDir}. They are in a private repository beside this one.`);
  process.exit(1);
}
// D1 refuses statements over 100 KB.
const MAX_STATEMENT = 90_000;

const quote = (value: string | number | null) =>
  value === null
    ? "NULL"
    : typeof value === "number"
      ? String(value)
      : `'${value.replaceAll("'", "''")}'`;

for (const lesson of LESSONS) {
  const checked = checkValue(lesson, LESSON_SCHEMA);
  if (!checked.ok) throw new Error(`${lesson.id}: ${checked.path} ${checked.message}`);
}

const now = Date.now();
const statements = LESSONS.flatMap((lesson, position) => {
  const version = createHash("sha256").update(JSON.stringify(lesson)).digest("hex").slice(0, 16);
  const row = [
    lesson.id,
    lesson.course ?? "",
    position,
    lesson.title,
    lesson.summary ?? null,
    lesson.group ?? null,
    version,
  ].map(quote);
  return [
    `INSERT INTO lesson_version (lesson_id, version, content, key, created_at) VALUES (${[
      lesson.id,
      version,
      JSON.stringify(servedLesson(lesson)),
      JSON.stringify(lessonKey(lesson)),
      now,
    ]
      .map(quote)
      .join(", ")}) ON CONFLICT DO NOTHING;`,
    `INSERT INTO lesson (id, course, position, title, summary, group_name, version, published, updated_at) VALUES (${row.join(", ")}, 1, ${now}) ON CONFLICT (id) DO UPDATE SET course = excluded.course, position = excluded.position, title = excluded.title, summary = excluded.summary, group_name = excluded.group_name, version = excluded.version, published = 1, updated_at = excluded.updated_at;`,
  ];
});
statements.push(
  `UPDATE lesson SET published = 0 WHERE id NOT IN (${LESSONS.map((l) => quote(l.id)).join(", ")});`,
);

const big = statements.find((s) => s.length > MAX_STATEMENT);
if (big) throw new Error(`A lesson is too big for D1: ${big.slice(0, 120)}…`);

const dir = mkdtempSync(join(tmpdir(), "sprocket-lessons-"));
const file = join(dir, "lessons.sql");
writeFileSync(file, statements.join("\n"));
try {
  execFileSync(
    "vp",
    ["exec", "void", "db", "execute", "--file", file, ...(remote ? ["--remote"] : [])],
    {
      cwd: studio,
      stdio: "inherit",
    },
  );
  console.log(
    `Published ${LESSONS.length} lessons to the ${remote ? "production" : "local"} database.`,
  );
} finally {
  rmSync(dir, { recursive: true, force: true });
}
