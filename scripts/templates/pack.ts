import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { toFile, type AssetFiles } from "../../apps/studio/src/project/files.ts";
import { assetsOf } from "../../apps/studio/src/project/assets.ts";
import { artIds, bundledArt } from "../../apps/studio/src/project/templateArt.ts";
import {
  templateArt,
  templateAssetIds,
  templateFile,
} from "../../apps/studio/src/project/templateAssets.ts";
import { LOCAL_TEMPLATES } from "../../apps/studio/src/project/templateList.ts";
import { TEMPLATES } from "../../apps/studio/src/project/templates.ts";
import {
  templateSoundIds,
  templateSoundPath,
} from "../../apps/studio/src/project/templateSounds.ts";
import { lessonsDir } from "../lessons/find.ts";

// A template is code here, so the tests cover it, and its art, sounds, and fonts are in the private
// repository. Together they're a `.sprocket` file, which New Project downloads. The dev server packs
// one when it's asked for; a deploy packs them all into the studio's storage (`publish.ts`).

export const templatesDir = join(lessonsDir, "templates");
/** Without the private repository, templates are packed without their files. */
export const hasTemplateFiles = existsSync(templatesDir);

const TYPES: Record<string, string> = {
  svg: "image/svg+xml",
  png: "image/png",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  woff2: "font/woff2",
};

export interface Packed {
  bytes: Uint8Array;
  type: string;
}

/** One picture, sound, or font, by the id that projects have for it. */
export async function templateAssetFile(id: string): Promise<Packed | undefined> {
  const drawn = templateArt(id) ?? bundledArt(id);
  if (drawn) return { bytes: new Uint8Array(await drawn.arrayBuffer()), type: drawn.type };
  const path = templateFile(id) ?? templateSoundPath(id);
  const file = path && join(templatesDir, path.replace(/^\/templates\//, ""));
  if (!file || !existsSync(file)) return undefined;
  return { bytes: new Uint8Array(readFileSync(file)), type: TYPES[file.split(".").pop()!]! };
}

export const packedTemplates = TEMPLATES.filter(({ id }) => !LOCAL_TEMPLATES[id]);

/** Runs something with the same new ids each time, so a template that didn't change packs the same. */
function withSteadyIds<T>(seed: string, make: () => T): T {
  const real = crypto.getRandomValues.bind(crypto);
  let count = 0;
  crypto.getRandomValues = (array) => {
    const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
    for (let at = 0; at < bytes.length; at += 32)
      bytes.set(
        createHash("sha256")
          .update(`${seed}:${count++}`)
          .digest()
          .subarray(0, bytes.length - at),
        at,
      );
    return array;
  };
  try {
    return make();
  } finally {
    crypto.getRandomValues = real;
  }
}
// Zip files keep the local time, so this is the same in every time zone.
const PACKED_AT = new Date(2027, 0, 1);

export async function packTemplate(id: string): Promise<Packed | undefined> {
  const template = packedTemplates.find((t) => t.id === id);
  if (!template) return undefined;
  const project = withSteadyIds(id, () => ({ ...template.make(), type: template.type }));
  const files: AssetFiles = {};
  for (const asset of assetsOf(project)) {
    const file = await templateAssetFile(asset.id);
    if (file) files[asset.id] = file.bytes;
    else if (hasTemplateFiles) throw new Error(`${id} has no file for ${asset.id}.`);
  }
  return { bytes: toFile(project, files, undefined, {}, PACKED_AT), type: "application/zip" };
}

/** Every one there is or was: projects made from a template can still ask for theirs. */
export const allTemplateAssets = () => [
  ...new Set([...templateAssetIds(), ...artIds(), ...templateSoundIds()]),
];
