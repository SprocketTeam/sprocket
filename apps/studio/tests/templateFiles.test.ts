import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { describe, expect, test, vi } from "vite-plus/test";
import {
  allTemplateAssets,
  hasTemplateFiles,
  packedTemplates,
  packTemplate,
  templateAssetFile,
  templatesDir,
} from "../../../scripts/templates/pack.ts";
import { fromFile } from "../src/project/files.ts";
import { templateFile } from "../src/project/templateAssets.ts";
import { OLD_ART, OLD_PNGS } from "../src/project/oldArt.ts";
import { importSvg } from "../src/project/svgImport.ts";
import { TEMPLATES } from "../src/project/templates.ts";

// In the private repository, which most people don't have.
const ROOT = pathToFileURL(`${templatesDir}/art/`);
const sets = (hasTemplateFiles ? readdirSync(ROOT) : []).filter(
  (name) => name !== "old" && !name.startsWith("."),
);

describe.skipIf(!hasTemplateFiles)("template files", () => {
  test("a used file is there, with the size the project says", () => {
    for (const template of TEMPLATES)
      for (const asset of template.make().assets ?? []) {
        const path = templateFile(asset.id);
        if (!path?.startsWith("/templates/art/")) continue;
        const file = `${templatesDir}${path.replace("/templates", "")}`;
        expect(existsSync(file), path).toBe(true);
        expect(statSync(file).size, path).toBe(asset.size);
      }
  });

  test("a template packs the same each time, so a release sends only what changed", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    // Each release starts fresh, and ids also count up from the start.
    const packedOn = async (date: Date) => {
      vi.setSystemTime(date);
      vi.resetModules();
      const pack = await import("../../../scripts/templates/pack.ts");
      const sums: [string, string][] = [];
      for (const { id } of pack.packedTemplates) {
        const { bytes } = (await pack.packTemplate(id))!;
        sums.push([id, createHash("md5").update(bytes).digest("hex")]);
      }
      return sums;
    };
    try {
      const first = await packedOn(new Date(2027, 1, 1));
      expect(await packedOn(new Date(2027, 2, 2))).toEqual(first);
    } finally {
      vi.useRealTimers();
      vi.resetModules();
    }
  });

  test.each(sets)("%s says where each of its files came from", (set) => {
    const folder = new URL(`${set}/`, ROOT);
    const sources = readFileSync(new URL("SOURCES.md", folder), "utf8");
    const missing = readdirSync(folder).filter(
      (name) => name !== "SOURCES.md" && !name.startsWith(".") && !sources.includes(`\`${name}\``),
    );
    expect(missing).toEqual([]);
  });

  test("pictures from replaced templates are still served", () => {
    for (const id of OLD_ART)
      expect(existsSync(new URL(`old/${id}.svg`, ROOT)), templateFile(id)).toBe(true);
    for (const [id, size] of Object.entries(OLD_PNGS)) {
      expect(statSync(new URL(`old/${id}.png`, ROOT)).size, id).toBe(size);
      expect(templateFile(id)).toBe(`/templates/art/old/${id}.png`);
    }
  });

  test("the Sprite Editor reads every SVG as shapes", () => {
    for (const set of sets)
      for (const name of readdirSync(new URL(`${set}/`, ROOT)).filter((n) => n.endsWith(".svg"))) {
        const doc = importSvg(readFileSync(new URL(`${set}/${name}`, ROOT), "utf8"))!;
        expect(doc.shapes.length, name).toBeGreaterThan(0);
        expect(
          doc.shapes.filter((s) => s.kind === "image"),
          name,
        ).toEqual([]);
      }
  });

  test.each(packedTemplates.map(({ id }) => id))(
    "%s is a file that opens, with everything it uses in it",
    async (id) => {
      const { project, files } = fromFile((await packTemplate(id))!.bytes, id);
      expect(Object.keys(files).toSorted()).toEqual(
        (project.assets ?? []).map((asset) => asset.id).toSorted(),
      );
      for (const asset of project.assets ?? [])
        expect(files[asset.id]!.length, asset.name).toBe(asset.size);
    },
  );

  test("older projects find every file that a template ever had", async () => {
    for (const id of allTemplateAssets()) expect(await templateAssetFile(id), id).toBeDefined();
  });
});
