import { pressLink } from "./press.ts";
import { planLink, type LinkRule } from "./rule.ts";

const LINKS = "a, area, math, math *";
const HELD = "data-held-link";
const REAL = "data-real-link";
// These run code, go somewhere by themselves, give a link its address back, or hide one from here:
// a template can be a shadow root, and a noscript is read differently where scripts are on.
const REMOVED = "script, noscript, template, animate, set, meta[http-equiv], iframe, object, embed";

// Made on the first use, because the server can't make one while it loads.
let made: string | undefined;
const nonce = () => (made ??= crypto.randomUUID());

// Only what a README shows. The one script is ours, and no other page can be inside it.
const policy = () =>
  `default-src 'none'; script-src 'nonce-${nonce()}'; img-src https: data:; media-src https:; style-src 'unsafe-inline'; form-action 'none'`;

/**
 * Tells the studio which link was pressed, and looks again for links as the browser reads the page:
 * bad HTML can become other tags the second time it's read.
 */
const script = () => `
new MutationObserver(() => {
  for (const link of document.querySelectorAll(${JSON.stringify(LINKS)})) {
    if (link.getAttribute("${REAL}") === "${nonce()}") continue;
    for (const { name, value } of [...link.attributes])
      if (/(^|:)href$/i.test(name) && !value.startsWith("about:srcdoc#")) link.removeAttribute(name);
  }
}).observe(document, { childList: true, subtree: true });
const press = (e) => {
  const link = e.target.closest?.("[${HELD}]");
  if (!link) return;
  e.preventDefault();
  parent.postMessage({ pressedLink: Number(link.getAttribute("${HELD}")) }, "*");
};
addEventListener("click", press);
addEventListener("auxclick", (e) => e.button === 1 && press(e));
addEventListener("keydown", (e) => e.key === "Enter" && press(e));
`;

/**
 * Someone else's page with every link planned, for a frame with an origin of its own. A link that
 * doesn't just open has no address in the page, and `listen` handles a press on it.
 */
export function holdLinks(html: string, rule: LinkRule) {
  const page = new DOMParser().parseFromString(html, "text/html");
  const base = page.querySelector("base")?.getAttribute("href") || undefined;
  for (const el of page.querySelectorAll(REMOVED)) el.remove();
  const held: string[] = [];
  for (const link of page.querySelectorAll<HTMLElement | SVGAElement>(LINKS)) {
    link.removeAttribute(HELD);
    link.removeAttribute(REAL);
    const written = link.getAttribute("href") ?? link.getAttribute("xlink:href");
    for (const name of ["href", "xlink:href", "ping", "download", "target"])
      link.removeAttribute(name);
    if (!written) continue;
    if (written.startsWith("#")) {
      // A place in the page itself, which `base` would send to another site.
      link.setAttribute("href", `about:srcdoc${written}`);
      link.setAttribute("target", "_self");
      continue;
    }
    const address = URL.canParse(written, base) ? new URL(written, base).href : written;
    const { href, press } = planLink(address, rule, location.origin);
    if (href && rule === "open") {
      link.setAttribute("href", href);
      link.setAttribute(REAL, nonce());
      link.setAttribute("target", "_blank");
      link.setAttribute("rel", "noopener noreferrer");
      continue;
    }
    link.setAttribute(HELD, String(held.push(address) - 1));
    link.setAttribute("role", "link");
    link.setAttribute("tabindex", "0");
    link.setAttribute("style", "color: var(--link); text-decoration: underline; cursor: pointer");
    if (press?.kind === "off") {
      link.setAttribute("aria-disabled", "true");
      link.removeAttribute("title");
    }
  }
  const meta = page.createElement("meta");
  meta.httpEquiv = "Content-Security-Policy";
  meta.content = policy();
  const ours = page.createElement("script");
  ours.setAttribute("nonce", nonce());
  ours.textContent = script();
  // First, because an unclosed comment in the page would hide whatever is after it.
  page.head.prepend(meta, ours);

  const listen = (frame: HTMLIFrameElement) => {
    const hear = ({ source, data }: MessageEvent<{ pressedLink?: unknown } | null>) => {
      if (source !== frame.contentWindow) return;
      const address = held[Number(data?.pressedLink)];
      if (address === undefined) return;
      const { href, press } = planLink(address, rule, location.origin);
      // The frame can't open tabs unless its links are real ones, so Sprocket's own open from here.
      if (press) void pressLink(frame, address, press);
      else window.open(href, "_blank", "noopener,noreferrer");
    };
    window.addEventListener("message", hear);
    return () => window.removeEventListener("message", hear);
  };
  return {
    html: `<!doctype html>${page.documentElement.outerHTML}`,
    sandbox:
      rule === "open"
        ? "allow-scripts allow-popups allow-popups-to-escape-sandbox"
        : "allow-scripts",
    listen,
  };
}
