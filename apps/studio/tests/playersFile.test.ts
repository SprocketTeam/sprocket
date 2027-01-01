import { b } from "@sprocket/lang";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { expect, test } from "vite-plus/test";
import { playersFile } from "../src/cloud/playersFile.ts";
import type { Project } from "../src/project/model.ts";
import { fromFile, toFile } from "../src/project/files.ts";
import { migrateProject } from "../src/project/migrate.ts";
import { TEMPLATES } from "../src/project/templates.ts";

const SECRET = "the-boss-has-37-lives";
const code = (text: string) => b.program({ scripts: [b.onStart([b.do(b.text(text))])] });
const project = (): Project => ({
  ...migrateProject(TEMPLATES[0]!.make()),
  folders: [{ id: "f", name: "Rules" }],
  assets: [{ id: "a", name: "Höp.png", type: "image/png", size: 3 }],
  files: [
    { id: "h", name: "Hud", program: code("hello") },
    { id: "m", name: "Mätch", program: code(SECRET), server: true, folder: "f" },
    { id: "z", name: "Last", program: code("bye") },
  ],
});
const buffer = (bytes: Uint8Array) => Uint8Array.from(bytes).buffer;
const joined = (parts: Uint8Array[] | null) => {
  expect(parts).not.toBeNull();
  return new Uint8Array(Buffer.concat(parts!));
};
const texts = (zip: Uint8Array) =>
  Object.values(unzipSync(zip))
    .map((d) => strFromU8(d))
    .join();

test("everything but the server script's code is the same, in the same order", () => {
  const from = project();
  const served = joined(playersFile(buffer(toFile(from, { a: new Uint8Array([1, 2, 3]) }))));
  expect(texts(served)).not.toContain(SECRET);

  const original = fromFile(toFile(from, { a: new Uint8Array([1, 2, 3]) }), "It");
  const got = fromFile(served, "It");
  expect(got.files).toEqual(original.files);
  expect(got.project.files?.map((f) => [f.name, f.folder, !!f.server])).toEqual([
    ["Hud", undefined, false],
    ["Mätch", "f", true],
    ["Last", undefined, false],
  ]);
  const withoutMatch = (p: Project) => ({ ...p, files: p.files?.filter((f) => f.id !== "m") });
  expect(withoutMatch(got.project)).toEqual(withoutMatch(original.project));
});

test("files that aren't the project's are left out", () => {
  const entries = unzipSync(toFile(project()));
  const served = joined(
    playersFile(
      buffer(
        zipSync({ ...entries, "timeline.json": strToU8(SECRET), "old/a.txt": strToU8(SECRET) }),
      ),
    ),
  );
  expect(texts(served)).not.toContain(SECRET);
  expect(fromFile(served, "It").history).toBeUndefined();
});

test("assets aren't copied, because a Worker has 128 MB for a file of up to 50 MB", () => {
  const file = buffer(toFile(project(), { a: new Uint8Array(1_000_000).fill(7) }));
  const parts = playersFile(file)!;
  const copied = parts.filter((p) => p.buffer !== file).reduce((sum, p) => sum + p.length, 0);
  expect(copied).toBeLessThan(50_000);
});

test("a damaged file isn't served", () => {
  const file = new Uint8Array(buffer(toFile(project())));
  expect(playersFile(buffer(file.subarray(0, file.length - 30)))).toBeNull();
  expect(playersFile(buffer(file.slice().fill(0, 0, 40)))).toBeNull();
  expect(playersFile(new ArrayBuffer(0))).toBeNull();
});
