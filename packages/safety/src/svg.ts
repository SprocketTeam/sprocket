// Makes an SVG from someone else safe to draw, or to open by itself, where its scripts would run
// as Sprocket's own page (ADR 0078). It reads the file and writes a new one with only what's
// allowed, so nothing the reader misunderstood gets through.

export interface XNode {
  tag: string;
  attrs: Record<string, string>;
  children: (XNode | string)[];
}

const MAX_DEPTH = 256;

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const decode = (text: string) =>
  text.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (all, e: string) => {
    if (e[0] === "#") {
      const code =
        e[1] === "x" || e[1] === "X" ? Number.parseInt(e.slice(2), 16) : Number(e.slice(1));
      return Number.isFinite(code) && code > 0 && code < 0x110000
        ? String.fromCodePoint(code)
        : all;
    }
    return Object.hasOwn(ENTITIES, e) ? ENTITIES[e]! : all;
  });

/** A small XML reader: elements, attributes and text; comments, declarations and doctypes skipped. Null when it's nested too deep. */
export function parseXml(src: string): XNode | null {
  const root: XNode = { tag: "#root", attrs: {}, children: [] };
  const stack = [root];
  let i = 0;
  const ATTR = /\s*([^\s=/>]+)\s*(?:=\s*("[^"]*"|'[^']*'|[^\s>]+))?/y;
  while (i < src.length) {
    const lt = src.indexOf("<", i);
    const top = stack.at(-1)!;
    if (lt < 0 || lt > i) {
      const text = src.slice(i, lt < 0 ? src.length : lt);
      if (text.trim() || top !== root) top.children.push(decode(text));
      if (lt < 0) break;
    }
    i = lt;
    if (src.startsWith("<!--", i)) {
      const end = src.indexOf("-->", i + 4);
      i = end < 0 ? src.length : end + 3;
    } else if (src.startsWith("<![CDATA[", i)) {
      const end = src.indexOf("]]>", i + 9);
      top.children.push(src.slice(i + 9, end < 0 ? src.length : end));
      i = end < 0 ? src.length : end + 3;
    } else if (src.startsWith("<?", i)) {
      const end = src.indexOf("?>", i + 2);
      i = end < 0 ? src.length : end + 2;
    } else if (src.startsWith("<!", i)) {
      let depth = 0;
      let j = i + 2;
      for (; j < src.length; j++) {
        if (src[j] === "[") depth++;
        else if (src[j] === "]") depth--;
        else if (src[j] === ">" && depth <= 0) break;
      }
      i = j + 1;
    } else if (src.startsWith("</", i)) {
      const end = src.indexOf(">", i);
      const name = src.slice(i + 2, end < 0 ? src.length : end).trim();
      const at = stack.map((n) => n.tag).lastIndexOf(name);
      if (at > 0) stack.length = at;
      i = end < 0 ? src.length : end + 1;
    } else {
      const name = /^<([^\s/>]+)/.exec(src.slice(i, i + 200))?.[1];
      if (!name) {
        top.children.push("<");
        i++;
        continue;
      }
      const node: XNode = { tag: name, attrs: {}, children: [] };
      i += name.length + 1;
      for (;;) {
        ATTR.lastIndex = i;
        const m = ATTR.exec(src);
        if (!m || !m[1]) break;
        let v = m[2] ?? "";
        if (v[0] === '"' || v[0] === "'") v = v.slice(1, -1);
        node.attrs[m[1]] = decode(v);
        i = ATTR.lastIndex;
      }
      while (i < src.length && /\s/.test(src[i]!)) i++;
      const selfClosing = src[i] === "/";
      i = src.indexOf(">", i);
      i = i < 0 ? src.length : i + 1;
      top.children.push(node);
      if (!selfClosing) stack.push(node);
      if (stack.length > MAX_DEPTH) return null;
    }
  }
  return root.children.find((c): c is XNode => typeof c !== "string") ?? null;
}

const ELEMENTS = new Set(
  (
    "svg g defs symbol use switch view title desc metadata style " +
    "path rect circle ellipse line polyline polygon image text tspan textPath " +
    "linearGradient radialGradient stop pattern clipPath mask marker filter " +
    "feBlend feColorMatrix feComponentTransfer feComposite feConvolveMatrix feDiffuseLighting " +
    "feDisplacementMap feDistantLight feDropShadow feFlood feFuncA feFuncB feFuncG feFuncR " +
    "feGaussianBlur feImage feMerge feMergeNode feMorphology feOffset fePointLight " +
    "feSpecularLighting feSpotLight feTile feTurbulence " +
    "animate animateTransform animateMotion mpath set"
  ).split(" "),
);
const ANIMATIONS = new Set(["animate", "animateTransform", "animateMotion", "set"]);
const PICTURES = new Set(["image", "feImage"]);

const RASTER = /^data:image\/(?:png|jpe?g|gif|webp);base64,[a-z0-9+/=\s]*$/i;
const NESTED = /^data:image\/svg\+xml(?:;charset=[\w-]+)?(;base64)?,(.*)$/is;
const FONT =
  /^data:(?:font\/|application\/(?:x-)?font)[\w.+-]*(?:;charset=[\w-]+)?;base64,[a-z0-9+/=\s]*$/i;
/** SVGs inside SVGs: the vector editor writes one level, and one more is generous. */
const MAX_NESTED = 3;
/** Drawing `use` of `use` of `use` can grow without end from a tiny file. */
const MAX_DRAWN = 100_000;

const localName = (tag: string) => tag.slice(tag.indexOf(":") + 1);
const escapeXml = (text: string) =>
  text
    // Not allowed in XML, even escaped: one of them breaks the whole picture.
    .replace(/(?![\t\n\r])[\p{Cc}\p{Cs}\ufffe\uffff]/gu, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    // XML turns these into spaces inside an attribute.
    .replace(/[\t\n\r]/g, (c) => `&#${c.charCodeAt(0)};`);

const CSS_LOADS =
  /@import|image-set\s*\(|\bimage\s*\(|\bsrc\s*\(|expression\s*\(|binding\s*:|behavior\s*:/i;
const CSS_URL = /url\(\s*("[^"]*"?|'[^']*'?|[^)]*)\s*\)?/gi;

function cssTargetAllowed(written: string): boolean {
  const target = written.replace(/^["']|["']$/g, "").trim();
  return target.startsWith("#") || RASTER.test(target) || FONT.test(target);
}

/** CSS that loads nothing: `url()` keeps only parts of the same file, pictures, and fonts inside it. */
function cleanCss(css: string): string {
  const text = css.replace(/\/\*[\s\S]*?(?:\*\/|$)/g, "").replace(/@import[^;]*;?/gi, "");
  if (CSS_LOADS.test(text)) return "";
  if (text.includes("\\")) {
    const meant = text.replace(
      /\\(?:([0-9a-f]{1,6})\s?|([\s\S]))/gi,
      (_, hex: string, c: string) => {
        const code = hex ? Number.parseInt(hex, 16) : 0;
        return hex ? (code < 0x110000 ? String.fromCodePoint(code) : "") : c;
      },
    );
    const loads = [...meant.matchAll(CSS_URL)].some((m) => !cssTargetAllowed(m[1]!));
    if (loads || CSS_LOADS.test(meant)) return "";
  }
  return text.replace(CSS_URL, (all, target: string) => (cssTargetAllowed(target) ? all : "none"));
}

function cleanHref(tag: string, value: string, level: number): string | undefined {
  const href = value.trim();
  if (href.startsWith("#")) return href;
  if (!PICTURES.has(tag)) return undefined;
  if (RASTER.test(href)) return href;
  const nested = NESTED.exec(href);
  if (!nested || level >= MAX_NESTED) return undefined;
  try {
    const inside = nested[1]
      ? new TextDecoder().decode(Uint8Array.from(atob(nested[2]!), (c) => c.charCodeAt(0)))
      : decodeURIComponent(nested[2]!);
    const clean = write(inside, level + 1);
    return clean && `data:image/svg+xml,${encodeURIComponent(clean)}`;
  } catch {
    return undefined;
  }
}

function cleanAttributes(tag: string, node: XNode, level: number): string {
  const kept = new Map<string, string>();
  for (const [name, value] of Object.entries(node.attrs)) {
    if (name === "href" || name === "xlink:href") {
      const href = cleanHref(tag, value, level);
      if (href && (name === "href" || !kept.has("href"))) kept.set("href", href);
    } else if (name === "xml:space") kept.set(name, value);
    else if (/^[a-z_][\w.-]*$/i.test(name) && !/^(?:on|xmlns|src$)/i.test(name))
      kept.set(name, /[(\\@]/.test(value) ? cleanCss(value) : value);
  }
  return [...kept].map(([name, value]) => ` ${name}="${escapeXml(value)}"`).join("");
}

function writeNode(node: XNode | string, level: number, uses: boolean): string {
  if (typeof node === "string") return escapeXml(node);
  // A link's children stay as a plain group.
  const tag = localName(node.tag) === "a" ? "g" : localName(node.tag);
  if (!ELEMENTS.has(tag) || (tag === "use" && !uses)) return "";
  // An animation could set an address after everything here was checked.
  if (ANIMATIONS.has(tag) && /href|^on|^style$/i.test(node.attrs.attributeName ?? "")) return "";
  const attributes = cleanAttributes(tag, node, level);
  const text = (c: XNode | string) => (typeof c === "string" ? c : "");
  const inside =
    tag === "style"
      ? escapeXml(cleanCss(node.children.map(text).join("")))
      : node.children.map((child) => writeNode(child, level, uses)).join("");
  return inside ? `<${tag}${attributes}>${inside}</${tag}>` : `<${tag}${attributes}/>`;
}

/** Whether a picture draws a sensible number of elements, counting each copy that `use` makes. */
function drawsFew(root: XNode): boolean {
  const ids = new Map<string, XNode>();
  const collect = (node: XNode) => {
    if (node.attrs.id) ids.set(node.attrs.id, node);
    for (const child of node.children) if (typeof child !== "string") collect(child);
  };
  collect(root);
  const known = new Map<XNode, number>();
  const count = (node: XNode, depth: number): number => {
    const before = known.get(node);
    if (before !== undefined) return before;
    if (depth > MAX_DEPTH * 2) return Infinity;
    // Until it's counted, one that contains itself adds nothing: browsers don't draw those.
    known.set(node, 0);
    let total = 1;
    for (const child of node.children)
      if (typeof child !== "string") total += count(child, depth + 1);
    const href = (node.attrs.href ?? node.attrs["xlink:href"] ?? "").trim();
    const target = localName(node.tag) === "use" ? ids.get(href.slice(1)) : undefined;
    if (target) total += count(target, depth + 1);
    known.set(node, total);
    return total;
  };
  return count(root, 0) <= MAX_DRAWN;
}

function write(source: string, level: number): string | undefined {
  const root = parseXml(source.replace(/^\ufeff/, ""));
  if (!root || localName(root.tag) !== "svg") return undefined;
  const written = writeNode(root, level, drawsFew(root));
  return written.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
}

/** The SVG without scripts, links, and anything from outside the file. Nothing when it isn't an SVG. */
export const cleanSvg = (source: string): string | undefined => write(source, 0);
