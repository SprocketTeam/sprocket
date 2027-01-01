import { zipSync, type Zippable } from "fflate";
import { safeFileName, saveFile } from "../../ui/saveFile.ts";
import type { ExportedApp } from "../../player/data.ts";
import { appDetails } from "../appDetails.ts";
import { assetIdOf, assetsOf, findAsset, getAssetBytes, isImage } from "../assets.ts";
import { iconsOf } from "../icons.ts";
import type { Project } from "../model.ts";
import type { Pixels } from "../sheetCutter.ts";
import { defaultIcon, ICON_SIZE } from "./icons.ts";
import { platformOf, signInWorks, type Choices } from "./platforms.ts";
import { tauriFiles } from "./tauri.ts";
import { voidFiles } from "./voidApp.ts";
import {
  itchProblems,
  webPage,
  websiteFiles,
  type ExportedFiles,
  type ExportInput,
} from "./website.ts";

// Loaded when an export starts, with the player.

export class ExportError extends Error {}

const PACKED_ALREADY = /\.(png|jpe?g|gif|webp|mp3|ogg|webm|m4a|woff2?|ico|icns)$/;

export function zipOf(files: ExportedFiles): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder();
  const zip: Zippable = {};
  for (const [path, data] of Object.entries(files))
    zip[path] = [
      typeof data === "string" ? encoder.encode(data) : data,
      { level: PACKED_ALREADY.test(path) ? 0 : 6 },
    ];
  return zipSync(zip) as Uint8Array<ArrayBuffer>;
}

/** Any picture the browser reads, fitted in a square. */
async function squarePixels(blob: Blob): Promise<Pixels> {
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    // An SVG without a size has none here.
    const width = image.naturalWidth || ICON_SIZE;
    const height = image.naturalHeight || ICON_SIZE;
    const canvas = Object.assign(document.createElement("canvas"), {
      width: ICON_SIZE,
      height: ICON_SIZE,
    });
    const context = canvas.getContext("2d", { willReadFrequently: true })!;
    const scale = Math.min(ICON_SIZE / width, ICON_SIZE / height);
    // Small pictures are pixel art, which blurs when it grows.
    context.imageSmoothingEnabled = Math.max(width, height) > 128;
    context.imageSmoothingQuality = "high";
    context.drawImage(
      image,
      (ICON_SIZE - width * scale) / 2,
      (ICON_SIZE - height * scale) / 2,
      width * scale,
      height * scale,
    );
    return context.getImageData(0, 0, ICON_SIZE, ICON_SIZE);
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function readInput(workspace: string, project: Project) {
  const { default: player } = await import("virtual:sprocket-player");
  const details = appDetails(project);
  const assets: ExportInput["assets"] = [];
  const missing: string[] = [];
  const picture = async (ref: string) => {
    const asset = findAsset(project, assetIdOf(ref) ?? "");
    if (!asset || !isImage(asset)) return undefined;
    const blob = await getAssetBytes(workspace, asset.id);
    return blob && { type: asset.type, blob };
  };
  for (const asset of assetsOf(project)) {
    const blob = await getAssetBytes(workspace, asset.id);
    if (blob)
      assets.push({
        id: asset.id,
        type: asset.type,
        bytes: new Uint8Array(await blob.arrayBuffer()),
      });
    else missing.push(asset.name);
  }
  const icon = await picture(details.icon);
  const share = await picture(details.sharePicture);
  const typed = icon && new Blob([icon.blob], { type: icon.type });
  const drawn = typed && (await squarePixels(typed).catch(() => undefined));
  const input: ExportInput = {
    project,
    details: { ...details, ...(!drawn && { icon: "" }) },
    storage: workspace,
    player,
    assets,
    icons: await iconsOf(project),
    icon: drawn ?? defaultIcon(project.type === "game", details.themeColor),
    ...(share && {
      sharePicture: { type: share.type, bytes: new Uint8Array(await share.blob.arrayBuffer()) },
    }),
  };
  return { input, missing };
}

export interface BuiltExport {
  name: string;
  extension: "html" | "zip";
  contents: string | Uint8Array<ArrayBuffer>;
  /** Assets whose bytes weren't here and couldn't be downloaded. */
  missing: string[];
}

/** Makes the file for a platform. `signIn` is what the page needs for Sign in with Sprocket. */
export async function buildExport(
  workspace: string,
  project: Project,
  choices: Choices,
  signIn?: ExportedApp,
): Promise<BuiltExport> {
  const { input, missing } = await readInput(workspace, project);
  const { extension, suffix } = platformOf(choices.platform);
  const app = signInWorks(choices.platform) ? signIn : undefined;
  const file = safeFileName(project.name, "project");
  const built = (contents: BuiltExport["contents"]): BuiltExport => ({
    name: `${file}${suffix && `-${suffix}`}.${extension}`,
    extension,
    contents,
    missing,
  });
  switch (choices.platform) {
    case "html":
      return built(await webPage(input, choices.packed, app));
    case "website":
      return built(
        zipOf(
          await websiteFiles(input, {
            manifest: true,
            offline: choices.installable,
            address: choices.address,
            ...(app && { app }),
          }),
        ),
      );
    case "itch": {
      const files = await websiteFiles(input);
      const problems = itchProblems(files);
      if (problems.length) throw new ExportError(problems.join(" "));
      return built(zipOf(files));
    }
    case "app":
      return built(zipOf(await tauriFiles(input)));
    case "void":
      return built(zipOf(await voidFiles(input, app)));
  }
}

export const saveExport = ({ name, contents, extension }: BuiltExport) =>
  saveFile({
    name,
    contents,
    extension,
    ...(extension === "html"
      ? { mime: "text/html", kind: "HTML page" }
      : { mime: "application/zip", kind: "Zip file" }),
  });
