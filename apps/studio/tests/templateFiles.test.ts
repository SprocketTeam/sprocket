import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { describe, expect, test } from "vite-plus/test";
import { templateFile } from "../src/project/templateAssets.ts";
import { OLD_ART, OLD_PNGS } from "../src/project/oldArt.ts";
import { importSvg } from "../src/project/svgImport.ts";
import { TEMPLATES } from "../src/project/templates.ts";

const ROOT = new URL("../public/templates/art/", import.meta.url);
const sets = readdirSync(ROOT).filter((name) => name !== "old" && !name.startsWith("."));

describe("template files", () => {
  test("a used file is there, with the size the project says", () => {
    for (const template of TEMPLATES)
      for (const asset of template.make().assets ?? []) {
        const path = templateFile(asset.id);
        if (!path?.startsWith("/templates/art/")) continue;
        const file = new URL(`../public${path}`, import.meta.url);
        expect(existsSync(file), path).toBe(true);
        expect(statSync(file).size, path).toBe(asset.size);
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
});
