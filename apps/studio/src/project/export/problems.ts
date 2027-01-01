import { APP_VERSION, type AppDetails } from "../appDetails.ts";
import { assetIdOf, assetsOf, findAsset, formatSize, isImage } from "../assets.ts";
import { mainFile, mainScene, type Project } from "../model.ts";
import { signInWorks, type Choices } from "./platforms.ts";
import { identifierProblem } from "./tauri.ts";
import { siteAddress } from "./website.ts";

export interface ExportProblem {
  /** An error stops the export. */
  level: "error" | "warning";
  text: string;
  /** Where to fix it. */
  fix?: "problems" | "settings";
}

export interface ProblemFacts {
  project: Project;
  details: AppDetails;
  choices: Choices;
  /** Problems in its scripts. */
  scripts: number;
  /** Extensions that don't come with Sprocket, by name. */
  extensions: string[];
  /** It has Cloud variables. */
  cloud: boolean;
  /** People can sign in to it. */
  signIn: boolean;
}

const BIG_PAGE = 25 * 1024 * 1024;

export function exportProblems(facts: ProblemFacts): ExportProblem[] {
  const { project, details, choices, scripts, extensions, cloud, signIn } = facts;
  const { platform } = choices;
  const problems: ExportProblem[] = [];
  const add = (level: ExportProblem["level"], text: string, fix?: ExportProblem["fix"]) =>
    problems.push({ level, text, ...(fix && { fix }) });

  if (!mainFile(project) && !mainScene(project)?.root)
    add("error", "The project is empty, so there's nothing to run.");
  if (platform === "app") {
    if (!APP_VERSION.test(details.version))
      add("error", "The version has to be three numbers, like 1.0.0.");
    const wrong = details.identifier && identifierProblem(details.identifier);
    if (wrong) add("error", wrong);
    else if (!details.identifier)
      add("warning", "Set the app identifier before you release the app. It can't change later.");
  }
  if (platform === "website" && choices.address.trim() && !siteAddress(choices.address))
    add("error", "The web address has to start with https://.");

  if (scripts)
    add(
      "warning",
      `${scripts === 1 ? "1 problem" : `${scripts} problems`} in scripts. The project may not run.`,
      "problems",
    );
  if (extensions.length)
    add(
      "warning",
      `Blocks from ${new Intl.ListFormat("en").format(extensions)} don't work in exports.`,
    );
  const icon = findAsset(project, assetIdOf(details.icon) ?? "");
  if (details.icon ? !icon || !isImage(icon) : platform !== "html")
    add(
      "warning",
      details.icon
        ? "The icon isn't in Assets, so a default one is used."
        : "No icon, so a default one is used.",
    );
  if (platform === "website" && details.sharePicture && !choices.address.trim())
    add("warning", "Link previews need the web address to show the share picture.");
  if (cloud && !(signIn && signInWorks(platform)))
    add(
      "warning",
      "Cloud variables stay on each person's device.",
      signInWorks(platform) ? "settings" : undefined,
    );
  if (project.files?.some((file) => file.server)) add("warning", "Matches don't work in exports.");
  const bytes = assetsOf(project).reduce((sum, asset) => sum + asset.size, 0);
  if (platform === "html" && bytes > BIG_PAGE)
    add(
      "warning",
      `The page is over ${formatSize(bytes)}, so it opens slowly. Website opens faster.`,
    );
  return problems.sort((a, b) => Number(b.level === "error") - Number(a.level === "error"));
}
