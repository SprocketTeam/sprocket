import { assetIdOf } from "./assets.ts";
import { isA, type PropValue, type SceneNode } from "./model.ts";
import { placedChildren, type CloneView } from "./session.ts";
import { spacesBefore } from "./paragraph.ts";
import { cssText, defaultsOf, inlineStyleOf, styleOf } from "./style.ts";

export type HtmlToken = {
  text: string;
  kind?: "tag" | "attr" | "value" | "text" | "comment";
  /** The part of a Paragraph it's from, whose line has several. */
  nodeId?: string;
};

export interface HtmlLine {
  depth: number;
  tokens: HtmlToken[];
  nodeId?: string;
}

type Props = Record<string, PropValue>;
type Attrs = [string, string | true][];

interface Element {
  tag: string;
  attrs: Attrs;
  text?: string;
  // Void elements and ones whose content we don't spell out.
  empty?: boolean;
  inner?: (Element | string)[];
}

/**
 * The page as HTML, the way a browser would see it: one element per node, its props as
 * attributes and inline styles. It's a reading aid, close to what Sprocket renders.
 */
export function toHtml(
  root: SceneNode | null,
  live?: (liveId: string) => Props | undefined,
  assetName?: (id: string) => string | undefined,
  clones: readonly CloneView[] = [],
) {
  if (!root) return [];
  let lines: HtmlLine[] = [];
  // Clones sit before their original, as in the preview; each reads its own live props.
  const children = (node: SceneNode, group: string, ids?: Record<string, string>) =>
    placedChildren(node, group, ids, clones);
  // A Paragraph's parts share one line, because a new line between two of them would be a space.
  const sentence = (parts: ReturnType<typeof children>, spaces: boolean): HtmlToken[] => {
    const before = spacesBefore(parts, spaces, clones, (id, node) => live?.(id) ?? node.props);
    return parts.flatMap(({ node, group, ids }, i) => {
      const space: HtmlToken[] = before[i] ? [{ text: " ", kind: "text" }] : [];
      if (node.type === "Node") return [...space, ...sentence(children(node, group, ids), spaces)];
      const all = lines;
      lines = [];
      visit(node, 0, group, ids, true);
      const own = lines.flatMap((line) =>
        line.tokens.map((t) => ({ ...t, nodeId: t.nodeId ?? line.nodeId })),
      );
      lines = all;
      return [...space, ...own];
    });
  };
  const visit = (
    node: SceneNode,
    depth: number,
    group = "",
    ids?: Record<string, string>,
    inline = false,
  ) => {
    const liveId = ids?.[node.id] ?? node.id;
    const clone = liveId !== node.id;
    if (isA(node.type, "Node2D")) {
      lines.push({ depth, nodeId: node.id, tokens: [comment(`${node.type} “${node.name}”`)] });
      return;
    }
    if (node.type === "Node") {
      lines.push({ depth, nodeId: node.id, tokens: [comment(`Node “${node.name}”`)] });
      for (const child of children(node, group, ids))
        visit(child.node, depth, child.group, child.ids);
      return;
    }
    if (!isA(node.type, "Control")) {
      lines.push({
        depth,
        nodeId: node.id,
        tokens: [comment(`${node.type} “${node.name}”: not shown`)],
      });
      return;
    }
    const p = { ...defaultsOf(node.type), ...(live?.(liveId) ?? node.props) };
    const el = elementOf(node, p, assetName);
    const text = inline && (node.type === "Label" || node.type === "Link");
    if (text && node.type === "Label") el.tag = "span";
    const css = text ? inlineStyleOf(node.type, p) : styleOf(node.type, p);
    if (!text && p.reserve && /(^|\n)$/.test(String(p.text ?? "")))
      css.minHeight = `${node.type === "Label" ? String(p.text ?? "").split("\n").length : 1}lh`;
    const font = assetIdOf(p.font);
    // Its name, not the one it's loaded under.
    if (font) css.fontFamily = `"${(assetName?.(font) ?? "font").replace(/\.[^.]+$/, "")}"`;
    const style = cssText(css);
    // Ids are unique on a page, so a clone names its original another way.
    const attrs: Attrs = [clone ? ["data-clone-of", node.name] : ["id", node.name], ...el.attrs];
    if (!p.visible || p.enabled === false) attrs.push(["hidden", true]);
    if (p["tooltip.text"]) attrs.push(["title", String(p["tooltip.text"])]);
    if (style) attrs.push(["style", style]);
    const open = openTag(el.tag, attrs);
    const placed = children(node, group, ids);
    if (el.empty) {
      lines.push({ depth, nodeId: node.id, tokens: open });
      return;
    }
    if (node.type === "Paragraph") {
      const parts = sentence(placed, p.spaces !== false);
      lines.push({ depth, nodeId: node.id, tokens: [...open, ...parts, ...closeTag(el.tag)] });
      return;
    }
    const inner = el.inner ?? [];
    if (!placed.length && inner.every((i) => typeof i === "string")) {
      const text = el.text ?? inner.join("");
      lines.push({
        depth,
        nodeId: node.id,
        tokens: [
          ...open,
          ...(text ? [{ text: escape(text), kind: "text" as const }] : []),
          ...closeTag(el.tag),
        ],
      });
      return;
    }
    lines.push({ depth, nodeId: node.id, tokens: open });
    for (const item of inner) lines.push(...innerLines(item, depth + 1, node.id));
    for (const child of placed) visit(child.node, depth + 1, child.group, child.ids);
    lines.push({ depth, nodeId: node.id, tokens: closeTag(el.tag) });
  };
  visit(root, 0);
  return lines;
}

function innerLines(item: Element | string, depth: number, nodeId: string): HtmlLine[] {
  if (typeof item === "string")
    return [{ depth, nodeId, tokens: [{ text: escape(item), kind: "text" }] }];
  const open = openTag(item.tag, item.attrs);
  if (item.empty) return [{ depth, nodeId, tokens: open }];
  return [
    {
      depth,
      nodeId,
      tokens: [...open, { text: escape(item.text ?? ""), kind: "text" }, ...closeTag(item.tag)],
    },
  ];
}

function elementOf(
  node: SceneNode,
  p: Props,
  assetName?: (id: string) => string | undefined,
): Element {
  const text = String(p.text ?? "");
  const box = (type: string, extra: Attrs = []): Element => ({
    tag: "input",
    empty: true,
    attrs: [["type", type], ...extra],
  });
  switch (node.type) {
    case "Form":
      return { tag: "form", attrs: [["novalidate", true]] };
    case "Field":
      return {
        tag: "label",
        attrs: [],
        inner: [
          { tag: "span", attrs: [], text: String(p.label) },
          ...(p.hint ? [{ tag: "small", attrs: [], text: String(p.hint) }] : []),
        ],
      };
    case "Label":
      return { tag: "p", attrs: [], text };
    case "Paragraph":
      return { tag: "p", attrs: [["dir", "auto"]] };
    case "Heading":
      return { tag: `h${String(p.level ?? 1)}`, attrs: [], text };
    case "Link":
      return { tag: "a", attrs: [["href", String(p.url)]], text };
    case "Image":
      return {
        tag: "img",
        empty: true,
        attrs: [
          ["src", srcOf(p.url, assetName)],
          ["alt", String(p.alt)],
        ],
      };
    case "Separator":
      return { tag: "hr", empty: true, attrs: [] };
    case "Dialog":
      return { tag: "dialog", attrs: p.visible ? [["open", true]] : [] };
    case "ProgressBar":
      return {
        tag: "progress",
        attrs: [
          ["value", String(p.value)],
          ["max", String(p.max)],
        ],
      };
    case "Button":
      return { tag: "button", attrs: [...disabled(p), ...named(p)], text };
    case "SubmitButton":
      return { tag: "button", attrs: [["type", "submit"], ...disabled(p), ...named(p)], text };
    case "CheckBox":
      return {
        tag: "label",
        attrs: [],
        inner: [box("checkbox", p.checked ? [["checked", true]] : []), text],
      };
    case "Switch":
      return {
        tag: "button",
        attrs: [
          ["role", "switch"],
          ["aria-checked", String(Boolean(p.on))],
        ],
        text,
      };
    case "TextInput":
      return box("text", fieldAttrs(p));
    case "TextArea":
      return {
        tag: "textarea",
        attrs: [["rows", String(p.rows)], ...fieldAttrs(p, false)],
        text: String(p.value ?? ""),
      };
    case "Dropdown":
    case "Combobox":
      return {
        tag: "select",
        attrs: disabled(p),
        inner: (Array.isArray(p.options) ? p.options : []).map((o) => ({
          tag: "option",
          attrs: o === p.value ? ([["selected", true]] as Attrs) : [],
          text: o,
        })),
      };
    case "Option":
      return { tag: p.action ? "button" : "option", attrs: disabled(p), text };
    case "Icon":
      return {
        tag: "i",
        attrs: [
          ["class", `ri-${String(p.icon)}`],
          p.alt ? ["aria-label", String(p.alt)] : ["aria-hidden", "true"],
        ],
      };
    case "Slider":
      return box("range", rangeAttrs(p));
    case "NumberInput":
      return box("number", rangeAttrs(p));
    case "List":
      return {
        tag: "ul",
        attrs: [],
        inner: (Array.isArray(p.items) ? p.items : []).map((item, i) =>
          p.checkable
            ? {
                tag: "li",
                attrs: [],
                inner: [
                  box(
                    "checkbox",
                    Array.isArray(p.checked) && p.checked[i] ? [["checked", true]] : [],
                  ),
                  item,
                ],
              }
            : { tag: "li", attrs: [], text: item },
        ),
      };
    case "Canvas":
      return {
        tag: "canvas",
        attrs: [
          ["width", String(p.width)],
          ["height", String(p.height)],
        ],
      };
    default:
      return { tag: "div", attrs: [] };
  }
}

const named = (p: Props): Attrs => (p.alt ? [["aria-label", String(p.alt)]] : []);

const disabled = (p: Props): Attrs => (p.disabled ? [["disabled", true]] : []);

function fieldAttrs(p: Props, withValue = true): Attrs {
  const attrs: Attrs = [];
  if (withValue && p.value) attrs.push(["value", String(p.value)]);
  if (p.placeholder) attrs.push(["placeholder", String(p.placeholder)]);
  if (p.required) attrs.push(["required", true]);
  if (p.error) attrs.push(["aria-invalid", "true"]);
  return attrs;
}

const rangeAttrs = (p: Props): Attrs => [
  ["value", String(p.value)],
  ["min", String(p.min)],
  ["max", String(p.max)],
  ["step", String(p.step)],
];

function openTag(tag: string, attrs: Attrs): HtmlToken[] {
  const tokens: HtmlToken[] = [{ text: `<${tag}`, kind: "tag" }];
  for (const [name, value] of attrs) {
    tokens.push({ text: ` ${name}`, kind: "attr" });
    if (value !== true) tokens.push({ text: "=" }, { text: `"${escape(value)}"`, kind: "value" });
  }
  tokens.push({ text: ">", kind: "tag" });
  return tokens;
}

const closeTag = (tag: string): HtmlToken[] => [{ text: `</${tag}>`, kind: "tag" }];

const comment = (text: string): HtmlToken => ({ text: `<!-- ${text} -->`, kind: "comment" });

const escape = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

/** An uploaded image shows by its file name, the way it would sit beside the page. */
function srcOf(url: PropValue | undefined, assetName?: (id: string) => string | undefined) {
  const id = assetIdOf(url);
  return (id && assetName?.(id)) || String(url ?? "");
}
