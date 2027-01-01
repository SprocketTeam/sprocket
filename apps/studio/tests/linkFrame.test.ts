// @vitest-environment jsdom
import { DOMAIN } from "@sprocket/course";
import { afterEach, expect, test, vi } from "vite-plus/test";
import { holdLinks } from "../src/links/frame.ts";
import { linkNotice } from "../src/links/press.ts";

const README = `<!doctype html><html><head><base href="https://github.com/o/r/blob/HEAD/" target="_blank"></head><body>
<a id="full" href="https://evil.example/x" title="https://evil.example/x" target="_self" ping="https://evil.example/ping">Full</a>
<a id="relative" href="LICENSE">License</a>
<a id="heading" href="#usage">Usage</a>
<a id="ours" href="https://docs.${DOMAIN}/apps">Docs</a>
<map><area id="area" href="https://evil.example/area"></map>
<math><mi id="math" href="https://evil.example/math">x</mi></math>
<svg><a id="svg" xlink:href="https://evil.example/svg"><animate attributeName="href" values="https://evil.example/anim"/><text>s</text></a></svg>
</body></html>`;

const read = (html: string) => new DOMParser().parseFromString(html, "text/html");

/** What the script in the frame sends when link number `pressedLink` is pressed. */
function press({ listen }: ReturnType<typeof holdLinks>, pressedLink: unknown, from?: Window) {
  const frame = document.createElement("iframe");
  document.body.append(frame);
  const stop = listen(frame);
  const source = from ?? frame.contentWindow;
  window.dispatchEvent(new MessageEvent("message", { source, data: { pressedLink } }));
  stop();
}

afterEach(() => {
  linkNotice.set(null);
  document.body.replaceChildren();
});

test("nothing in the page has an address when links are off or ask", () => {
  for (const rule of ["off", "ask", "unknown"] as const) {
    const { html } = holdLinks(README, rule);
    const page = read(html);
    for (const id of ["full", "relative", "area", "math", "svg"]) {
      const link = page.getElementById(id)!;
      expect(link.hasAttribute("href"), `${rule} ${id}`).toBe(false);
      expect(link.hasAttribute("ping")).toBe(false);
      expect(link.getAttribute("role")).toBe("link");
    }
    expect(html).not.toContain("evil.example/anim");
    if (rule === "off") expect(html).not.toContain("evil.example");
    expect(page.getElementById("heading")!.getAttribute("href")).toBe("about:srcdoc#usage");
  }
});

test("an adult's open in a new tab, whatever they asked for", () => {
  const page = read(holdLinks(README, "open").html);
  const link = page.getElementById("full")!;
  expect(link.getAttribute("href")).toBe("https://evil.example/x");
  expect(link.getAttribute("target")).toBe("_blank");
  expect(link.getAttribute("rel")).toBe("noopener noreferrer");
  expect(page.getElementById("relative")!.getAttribute("href")).toBe(
    "https://github.com/o/r/blob/HEAD/LICENSE",
  );
});

test("pressing one asks, or says that links are off", async () => {
  press(holdLinks(README, "ask"), 1);
  await vi.waitFor(() =>
    expect(linkNotice.get()).toMatchObject({
      kind: "ask",
      url: "https://github.com/o/r/blob/HEAD/LICENSE",
    }),
  );
  linkNotice.set(null);
  press(holdLinks(README, "off"), 0);
  await vi.waitFor(() => expect(linkNotice.get()).toMatchObject({ kind: "off" }));
  expect(linkNotice.get()).not.toHaveProperty("url");
});

test("Sprocket's own open for everyone, and only the frame is heard", () => {
  const open = vi.spyOn(window, "open").mockReturnValue(null);
  const off = holdLinks(README, "off");
  press(off, 2, window);
  press(off, 99);
  press(off, "x");
  expect(open).not.toHaveBeenCalled();
  press(off, 2);
  expect(open).toHaveBeenCalledWith(`https://docs.${DOMAIN}/apps`, "_blank", "noopener,noreferrer");
  expect(linkNotice.get()).toBeNull();
});

test("a README can't run code, leave by itself, or hide a link", () => {
  const { html, sandbox } = holdLinks(
    `<!doctype html><html><head></head><body><script>1</script><script nonce="x">2</script>
    <meta http-equiv="refresh" content="0;url=https://evil.example">
    <div><template shadowrootmode="open"><a href="https://evil.example">x</a></template></div>
    <noscript><p title="</noscript><a href='https://evil.example'>x</a>"></p></noscript>
    <iframe src="https://evil.example"></iframe>
    <a data-real-link="x" data-held-link="0">x</a></body></html>`,
    "off",
  );
  const page = read(html);
  expect(html).not.toContain("evil.example");
  expect(page.querySelectorAll("script")).toHaveLength(1);
  expect(page.querySelectorAll("meta[http-equiv]")).toHaveLength(1);
  // Before anything of the README's, which could hide it with an unclosed comment.
  expect([...page.head.children].slice(0, 2).map((el) => el.localName)).toEqual(["meta", "script"]);
  expect(page.querySelector("[data-held-link], [data-real-link]")).toBeNull();
  expect(sandbox).toBe("allow-scripts");
});
