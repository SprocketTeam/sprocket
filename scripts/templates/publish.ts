import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import {
  allTemplateAssets,
  hasTemplateFiles,
  packedTemplates,
  packTemplate,
  templateAssetFile,
  templatesDir,
  type Packed,
} from "./pack.ts";
import { templateAssetKey, templateKey } from "../../apps/studio/src/project/templateKeys.ts";

// Puts every template in the studio's storage in production, as `.sprocket` files, and the files
// that older projects ask for one at a time. A deploy runs it before the studio, which reads them.
// `--dry-run` only says what it would send.

const BUCKET = "sprocket-studio-storage";
const AT_ONCE = 8;
const TRIES = 5;
const dry = process.argv.includes("--dry-run");

if (!hasTemplateFiles) {
  console.error(`No template files at ${templatesDir}. They are in the private repository.`);
  process.exit(1);
}

const run = promisify(execFile);
/** Hundreds of requests, so one that the network drops is tried again. */
const cf = async (...args: string[]) => {
  for (let tries = 1; ; tries++)
    try {
      const all = ["r2", "objects", ...args, "--bucket-name", BUCKET];
      return (await run("cf", all, { maxBuffer: 1 << 26 })).stdout;
    } catch (error) {
      if (tries === TRIES) throw error;
      await new Promise((done) => setTimeout(done, 1000 * 2 ** (tries - 1)));
    }
};

interface Listed {
  key: string;
  etag: string;
}

/** What is there, by key. R2's etag is the MD5 of what was sent. */
async function stored(prefix: string): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  for (let after = ""; ;) {
    const answer: unknown = JSON.parse(
      await cf(
        "list",
        "--prefix",
        prefix,
        "--per-page",
        "1000",
        ...(after ? ["--start-after", after] : []),
      ),
    );
    const page = (
      Array.isArray(answer) ? answer : (answer as { result: Listed[] }).result
    ) as Listed[];
    for (const { key, etag } of page) found.set(key, etag.replaceAll('"', ""));
    if (page.length < 1000) return found;
    after = page.at(-1)!.key;
  }
}

const files = new Map<string, Packed>();
for (const { id } of packedTemplates) files.set(templateKey(id), (await packTemplate(id))!);
for (const id of allTemplateAssets())
  files.set(templateAssetKey(id), (await templateAssetFile(id))!);

const there = await stored("templates/");
const changed = [...files].filter(
  ([key, { bytes }]) => there.get(key) !== createHash("md5").update(bytes).digest("hex"),
);
console.log(`${changed.length} of ${files.size} files to send.`);
if (!dry && changed.length) {
  const failed: string[] = [];
  let sent = 0;
  const dir = mkdtempSync(join(tmpdir(), "sprocket-templates-"));
  try {
    const queue = changed.entries();
    await Promise.all(
      Array.from({ length: AT_ONCE }, async (_, lane) => {
        const file = join(dir, String(lane));
        for (const [, [key, { bytes, type }]] of queue) {
          writeFileSync(file, bytes);
          try {
            await cf("put", key, "--file", file, "--content-type", type);
            if (++sent % 50 === 0) console.log(`${sent} of ${changed.length}`);
          } catch (error) {
            failed.push(
              `${key}: ${(error as { stderr?: string }).stderr?.trim() || String(error)}`,
            );
          }
        }
      }),
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  if (failed.length) {
    console.error(`${failed.length} files didn't arrive:\n${failed.slice(0, 10).join("\n")}`);
    console.error("Run it again to send only what's missing.");
    process.exit(1);
  }
  console.log("Published the templates.");
}
