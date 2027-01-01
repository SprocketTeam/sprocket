import {
  findParent,
  isA,
  locateNode,
  type Project,
  type PropValue,
  type Scene,
  type SceneNode,
} from "./model.ts";
import { placedChildren, type CloneView, type Placed } from "./session.ts";
import { defaultsOf } from "./style.ts";

type Props = Record<string, PropValue>;
type PropsOf = (liveId: string, node: SceneNode) => Props;

/** What Unicode puts in a text for something that isn't text, like a picture. */
const PICTURE = "\uFFFC";

const CLOSES = /^[\p{Pe}.,;:!?…%‰°'’、。،؛؟।]/u;
const OPENS = /[\p{Ps}¿¡$€£¥₹@#/-]$/u;
const QUOTES = /["“”„«»‹›]/u;
// Written without spaces between words.
const UNSPACED =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}\u3000-\u303F\uFF00-\uFFEF]/u;

/** Whether two parts of a sentence need a space between them that neither has. */
export function needsSpace(before: string, after: string): boolean {
  if (!before || !after || /\s$/.test(before) || /^\s/.test(after)) return false;
  const last = /.$/su.exec(before)![0];
  const first = /^./su.exec(after)![0];
  if (UNSPACED.test(last) || UNSPACED.test(first)) return false;
  if (CLOSES.test(after) || OPENS.test(before)) return false;
  // The same mark can open or close, so what's on its other side decides.
  if (QUOTES.test(first) && !/^.[\p{L}\p{N}\p{Ps}\uFFFC]/u.test(after)) return false;
  if (QUOTES.test(last) && !/[\p{L}\p{N}\p{P}\p{S}\uFFFC].$/u.test(before)) return false;
  // A dash has spaces around it only when its text says so: "word—" or "— and".
  if (/[—–/]/.test(first)) return /^.\s/u.test(after);
  if (/[—–]/.test(last)) return /\s.$/u.test(before);
  return true;
}

function textOf(at: Placed, spaces: boolean, clones: readonly CloneView[], of: PropsOf): string {
  const { node } = at;
  const p = { ...defaultsOf(node.type), ...of(at.ids?.[node.id] ?? node.id, node) };
  if (p.enabled === false) return "";
  if (node.type === "Node") {
    const parts = placedChildren(node, at.group, at.ids, clones);
    const before = spacesBefore(parts, spaces, clones, of);
    return parts
      .map((part, i) => (before[i] ? " " : "") + textOf(part, spaces, clones, of))
      .join("");
  }
  if (!isA(node.type, "Control") || p.visible === false || p.position === "absolute") return "";
  return node.type === "Label" || node.type === "Link" ? String(p.text ?? "") : PICTURE;
}

/** Which parts of a Paragraph get a space before them. Hidden and empty parts don't count. */
export function spacesBefore(
  parts: readonly Placed[],
  spaces: boolean,
  clones: readonly CloneView[],
  of: PropsOf,
): boolean[] {
  let before = "";
  return parts.map((part) => {
    const text = textOf(part, spaces, clones, of);
    const space = spaces && needsSpace(before, text);
    before = text || before;
    return space;
  });
}

const PARTS = new Set(["Label", "Link", "Icon", "Image"]);

/** The picked nodes as parts of a new Paragraph, in page order, or nothing when they can't be. */
export function paragraphParts(
  project: Project,
  ids: readonly string[],
): { scene: Scene; parent: SceneNode; parts: SceneNode[] } | undefined {
  const scene = ids[0] === undefined ? undefined : locateNode(project, ids[0])?.scene;
  const parent = scene && findParent(scene.root, ids[0]!);
  if (!parent || parent.type === "Paragraph") return undefined;
  const parts = parent.children.filter((c) => ids.includes(c.id));
  const text = parts.some((c) => c.type === "Label" || c.type === "Link");
  if (parts.length !== ids.length || !text || !parts.every((c) => PARTS.has(c.type)))
    return undefined;
  return { scene, parent, parts };
}
