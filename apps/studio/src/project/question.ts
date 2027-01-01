import { isBuiltInNodeId, QUESTION_SCENE } from "./builtInScenes.ts";
import { expandTree } from "./instances.ts";
import {
  findScene,
  hasOwnScene,
  isA,
  type Project,
  type PropValue,
  type SceneNode,
} from "./model.ts";

/** The `ask` or `confirm` that waits for an answer. */
export interface Asked {
  id: number;
  kind: "ask" | "confirm";
  text: string;
  /** What changed in its dialog since it opened, like the text typed, by node id. */
  changes?: Record<string, Record<string, PropValue>>;
}

const PARTS = {
  message: { name: "Message", types: ["Label", "Heading"] },
  answer: { name: "Answer", types: ["TextInput", "TextArea"] },
  cancel: { name: "Cancel", types: ["Button"] },
  ok: { name: "OK", types: ["Button"] },
  no: { name: "No", types: ["Button"] },
  yes: { name: "Yes", types: ["Button"] },
} as const;
type Part = keyof typeof PARTS;
const ALL = Object.keys(PARTS) as Part[];
const NEEDS: Record<Asked["kind"], Part[]> = {
  ask: ["message", "answer", "cancel", "ok"],
  confirm: ["message", "no", "yes"],
};

export interface AskedView {
  /** Its running dialog, with ids like a spawned copy's. */
  root: SceneNode;
  parts: Partial<Record<Part, string>>;
  /** The text in its box. */
  answer: string;
  /** The project has its own copy of the prefab, and it has every part. */
  own: boolean;
}

const COPY = "question/spawn";
/** Whether a running node is in the dialog of a waiting question. */
export const isAskedId = (id: string) => id.startsWith(COPY);
export const askedId = ({ id }: Pick<Asked, "id">) => `${COPY}${id}`;

const isOn = ({ props }: SceneNode) => props.visible !== false && props.enabled !== false;

/** The parts someone can see and use, by the id they were made with, or by name for one made again. */
function partsIn(root: SceneNode): Partial<Record<Part, string>> {
  const usable: SceneNode[] = [];
  const visit = (node: SceneNode) => {
    if (!isOn(node)) return;
    if (node.props.disabled !== true) usable.push(node);
    node.children.forEach(visit);
  };
  root.children.forEach(visit);
  const found: Partial<Record<Part, string>> = {};
  for (const part of ALL) {
    const { name, types } = PARTS[part];
    const fits = usable.filter((n) => types.some((type) => isA(n.type, type)));
    const at =
      fits.find((n) => n.id.split("/").at(-1) === `built-in-${part}`) ??
      fits.find((n) => n.name === name && !isBuiltInNodeId(n.id.split("/").at(-1)!));
    if (at) found[part] = at.id;
  }
  return found;
}

function expanded(project: Project, id: string): SceneNode | null {
  const root = findScene(project, QUESTION_SCENE)?.root;
  if (root?.type !== "Dialog") return null;
  const { type, name } = root;
  const copy = { id, type, name, props: {}, instance: QUESTION_SCENE, children: [] };
  return expandTree(project, copy).root;
}

const missing = new WeakMap<Project, { root: boolean; parts: Part[] }>();

function missingFrom(project: Project) {
  let found = missing.get(project);
  if (!found) {
    const root = hasOwnScene(project, QUESTION_SCENE) ? expanded(project, COPY) : undefined;
    const parts = root && partsIn(root);
    found = { root: root === null, parts: parts ? ALL.filter((part) => !parts[part]) : [] };
    missing.set(project, found);
  }
  return found;
}

const usesOwn = (project: Project, kind: Asked["kind"]) => {
  if (!hasOwnScene(project, QUESTION_SCENE)) return false;
  const { root, parts } = missingFrom(project);
  return !root && !NEEDS[kind].some((part) => parts.includes(part));
};

const listed = (names: string[]) =>
  names.length < 3 ? names.join(" and ") : `${names.slice(0, -1).join(", ")}, and ${names.at(-1)!}`;

/** Why the project's own copy of the prefab can't be used. */
export function questionProblem(project: Project): string | undefined {
  const { root, parts } = missingFrom(project);
  if (!root && !parts.length) return undefined;
  const { name } = findScene(project, QUESTION_SCENE)!;
  if (root)
    return `\`ask\` and \`confirm\` show the built-in dialog, because the root of ${name} isn't a Dialog.`;
  const kinds = (["ask", "confirm"] as const).filter((kind) => !usesOwn(project, kind));
  const names = parts.map((part) => PARTS[part].name);
  return `${listed(kinds.map((kind) => `\`${kind}\``))} ${kinds.length > 1 ? "show" : "shows"} the built-in dialog, because ${listed(names)} ${names.length > 1 ? "are" : "is"} missing or off in ${name}.`;
}

let last: { project: Project; asked: Asked; view: AskedView } | undefined;

/** The dialog of a waiting question as it runs: only the parts its kind uses, with what it asks and what's typed. */
export function askedView(project: Project, asked: Asked): AskedView {
  if (last?.project === project && last.asked === asked) return last.view;
  const own = usesOwn(project, asked.kind);
  const from = own
    ? project
    : { ...project, styles: [], scenes: project.scenes.filter((s) => s.id !== QUESTION_SCENE) };
  const root = expanded(from, askedId(asked))!;
  const found = partsIn(root);
  const parts = Object.fromEntries(
    NEEDS[asked.kind].map((part) => [part, found[part]]),
  ) as AskedView["parts"];
  const unused = new Set(ALL.filter((part) => !(part in parts)).map((part) => found[part]));
  let answer = "";
  const visit = (node: SceneNode): SceneNode[] => {
    if (unused.has(node.id)) return [];
    const children = node.children.flatMap(visit);
    // A row that only held the other kind's buttons would leave a gap.
    if (node.children.length && !children.length) return [];
    const props: SceneNode["props"] = {
      ...node.props,
      ...(node.id === parts.message && { text: asked.text }),
      ...asked.changes?.[node.id],
    };
    if (node.id === parts.answer) answer = String(props.value ?? "");
    return [{ ...node, props, children }];
  };
  const view = {
    root: {
      ...root,
      props: { ...root.props, ...asked.changes?.[root.id], visible: true, enabled: true },
      children: root.children.flatMap(visit),
    },
    parts,
    answer,
    own,
  };
  last = { project, asked, view };
  return view;
}
