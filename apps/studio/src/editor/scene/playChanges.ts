import { fileChanges, fileText, projectFiles, type FileStatus } from "../../project/changes.ts";
import {
  allNodes,
  findScene,
  findScript,
  locateNode,
  sceneKind,
  type Asset,
  type Project,
  type Scene,
  type SceneKind,
  type SceneNode,
} from "../../project/model.ts";
import { store, useStudio } from "../../project/store.ts";
import { createRequest } from "../../extensions/requests.ts";
import { getSetting, useSetting } from "../../settings.ts";
import { runsLive } from "../../project/appProject.ts";

/** `remember` offers Don't ask again, which only the Stop button's own answer uses; `after` runs once answered. */
export const playChangesOffer = createRequest<{
  before: Project;
  remember: boolean;
  after?: () => void;
} | null>(null);

/** `choice` answers for this stop only, over the When the Game Stops setting; `then` runs once that's settled. */
export function afterPlay(given?: "ask" | "keep" | "discard", then?: () => void) {
  const choice = given ?? getSetting("run.onStop");
  const before = store.takeBeforePlay();
  // An app runs the whole time it's open, so what changed is the work itself.
  if (!before || runsLive(store.state.project)) return then?.();
  if (choice === "ask") return playChangesOffer.set({ before, remember: !given, after: then });
  if (choice === "discard") store.discardPlayChanges(before);
  then?.();
}

/** What happens to changes made while running; an app always keeps them. */
export function useOnStop() {
  const choice = useSetting("run.onStop");
  const app = useStudio((s) => runsLive(s.project));
  return app ? "keep" : choice;
}

export type PlayChangeKind = "scene" | "node" | "script" | "style" | "settings" | "asset";

export interface PlayChange {
  key: string;
  what: string;
  status: FileStatus;
  kind: PlayChangeKind;
  sceneKind?: SceneKind;
  /** What it read as at Run and now, line by line; "" where it didn't exist. */
  before: string;
  after: string;
}

const byId = <T extends { id: string }>(items: T[] | undefined) =>
  new Map((items ?? []).map((item) => [item.id, item]));

const lines = (values: Record<string, unknown>) =>
  Object.entries(values).map(([k, v]) => `${k}: ${JSON.stringify(v)}`);

const text = (rows: string[]) => (rows.length ? `${rows.join("\n")}\n` : "");

function sceneText(scene: Scene | undefined) {
  if (!scene) return "";
  const tree = (n: SceneNode, depth: number): string[] => [
    `${"  ".repeat(depth)}${n.name} (${n.type})`,
    ...n.children.flatMap((c) => tree(c, depth + 1)),
  ];
  return text([
    `name: ${scene.name}`,
    ...lines(scene.settings),
    ...(scene.root ? ["", "nodes:", ...tree(scene.root, 1)] : []),
  ]);
}

// A node's file text, plus what it doesn't show: parts, script variable values and the placed scene.
function nodeText(project: Project, id: string) {
  const base = fileText(project, id, "node");
  const node = locateNode(project, id)?.node;
  if (base === null || !node) return "";
  const scriptName = (sid: string) => findScript(project, sid)?.script.name ?? sid;
  return text([
    base.trimEnd(),
    ...(node.modifiers?.length ? [`modifiers: ${node.modifiers.join(", ")}`] : []),
    ...Object.entries(node.fields ?? {}).flatMap(([sid, values]) =>
      lines(values).map((l) => `${scriptName(sid)}.${l}`),
    ),
    ...(node.instance ? [`placed from: ${findScene(project, node.instance)?.name ?? "?"}`] : []),
  ]);
}

const scriptText = (project: Project, id: string) => fileText(project, id, "script") ?? "";

const styleText = (project: Project, id: string) => fileText(project, id, "style") ?? "";

const assetText = (asset: Asset | undefined) =>
  asset ? text([`name: ${asset.name}`, `type: ${asset.type}`, `size: ${asset.size} bytes`]) : "";

/** Everything that differs between the project at Run and now, one entry per thing. */
export function playChangeList(before: Project, after: Project): PlayChange[] {
  const list: PlayChange[] = [];
  const add = (change: Omit<PlayChange, "status">) => {
    if (change.before === change.after) return;
    // Settings always exist; only their values change.
    const status =
      change.kind === "settings" || (change.before && change.after)
        ? "modified"
        : change.before
          ? "deleted"
          : "added";
    list.push({ ...change, status });
  };
  const scenesBefore = byId(before.scenes);
  const scenesAfter = byId(after.scenes);
  // A scene that came or went is one change, not one per node.
  const whole = new Set<string>();
  for (const scene of [...before.scenes, ...after.scenes]) {
    const was = scenesBefore.get(scene.id);
    const now = scenesAfter.get(scene.id);
    if (list.some((c) => c.key === `scene:${scene.id}`)) continue;
    if (!was || !now) whole.add(scene.name);
    else if (JSON.stringify(was.settings) === JSON.stringify(now.settings) && was.name === now.name)
      continue;
    add({
      key: `scene:${scene.id}`,
      what:
        !was || !now
          ? scene.name
          : was.name !== now.name
            ? `${was.name} → ${now.name}`
            : `${scene.name} settings`,
      kind: "scene",
      sceneKind: sceneKind(scene),
      before: sceneText(was),
      after: sceneText(now),
    });
  }
  const listed = new Set<string>();
  for (const c of fileChanges(before, after)) {
    if (whole.has(c.path.split("/")[0]!)) continue;
    listed.add(c.id);
    const read = c.kind === "node" ? nodeText : c.kind === "style" ? styleText : scriptText;
    const change = {
      key: `${c.kind}:${c.id}`,
      what: (c.oldPath ? `${c.oldPath} → ${c.path}` : c.path).replace(/\.node\b/g, ""),
      kind: c.kind,
      before: read(before, c.id),
      after: read(after, c.id),
    };
    list.push({ ...change, status: c.status });
  }
  const paths = new Map(projectFiles(after).map((f) => [f.id, f.path.replace(/\.node$/, "")]));
  for (const node of after.scenes.flatMap((s) => allNodes(s.root))) {
    if (listed.has(node.id) || !locateNode(before, node.id)) continue;
    add({
      key: `node:${node.id}`,
      what: paths.get(node.id) ?? node.name,
      kind: "node",
      before: nodeText(before, node.id),
      after: nodeText(after, node.id),
    });
  }
  const filesAfter = byId(after.files);
  for (const file of [...(before.files ?? []), ...(after.files ?? [])]) {
    if (list.some((c) => c.key === `script:${file.id}`)) continue;
    const now = filesAfter.get(file.id);
    add({
      key: `script:${file.id}`,
      what: now?.name ?? file.name,
      kind: "script",
      before: scriptText(before, file.id),
      after: scriptText(after, file.id),
    });
  }
  const assetsBefore = byId(before.assets);
  const assetsAfter = byId(after.assets);
  for (const asset of [...(before.assets ?? []), ...(after.assets ?? [])]) {
    if (list.some((c) => c.key === `asset:${asset.id}`)) continue;
    add({
      key: `asset:${asset.id}`,
      what: asset.name,
      kind: "asset",
      before: assetText(assetsBefore.get(asset.id)),
      after: assetText(assetsAfter.get(asset.id)),
    });
  }
  add({
    key: "settings",
    what: "Project settings",
    kind: "settings",
    before: text(lines(before.settings)),
    after: text(lines(after.settings)),
  });
  if (!list.length)
    list.push({
      key: "project",
      what: "Project",
      kind: "settings",
      status: "modified",
      before: "",
      after: "",
    });
  return list;
}
