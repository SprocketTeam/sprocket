import { describe, expect, test } from "vite-plus/test";
import { cleanSvg } from "../src/svg.ts";

const svg = (inside: string, attributes = "") =>
  `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"${attributes}>${inside}</svg>`;
const clean = (inside: string, attributes?: string) => cleanSvg(svg(inside, attributes))!;
const data = (text: string) => `data:image/svg+xml;base64,${btoa(text)}`;

describe("what's taken out", () => {
  test.each([
    ["a script", "<script>evil()</script>"],
    ["a script with a prefix", '<x:script xmlns:x="http://www.w3.org/2000/svg">evil()</x:script>'],
    ["a script in CDATA", "<script><![CDATA[evil()]]></script>"],
    [
      "HTML",
      '<foreignObject><body xmlns="http://www.w3.org/1999/xhtml" onload="evil()"/></foreignObject>',
    ],
    [
      "HTML by namespace",
      '<g xmlns="http://www.w3.org/1999/xhtml"><img src="x" onerror="evil()"/></g>',
    ],
    ["an event handler", '<rect onclick="evil()"/>'],
    ["one in capitals", '<rect ONLOAD="evil()"/>'],
    ["one without quotes", "<rect onload=evil()/>"],
    ["a link", '<a href="javascript:evil()"><rect/></a>'],
    ["a link in entities", '<a href="&#106;avascript:evil()"><rect/></a>'],
    ["an animated address", '<a><set attributeName="xlink:href" to="javascript:evil()"/></a>'],
    ["an animated handler", '<animate attributeName="onclick" values="evil()"/>'],
    ["an outside picture", '<image href="https://evil.test/x.png"/>'],
    ["an outside picture without a scheme", '<image xlink:href="//evil.test/x.png"/>'],
    ["outside parts", '<use href="https://evil.test/x.svg#a"/>'],
    ["parts in a data URL", `<use href="${data(svg("evil"))}"/>`],
    ["HTML in a data URL", '<image href="data:text/html,evil"/>'],
    ["an import", '<style>@import "https://evil.test/x.css";</style>'],
    ["an outside url()", "<style>rect{fill:url(https://evil.test/x)}</style>"],
    ["one that isn't closed", "<style>rect{fill:url(https://evil.test/x</style>"],
    ["one written with escapes", "<style>rect{fill:\\75 rl(https://evil.test/x)}</style>"],
    ["one split by a comment", "<style>@im/**/port 'https://evil.test/x';</style>"],
    ["one in a style attribute", '<rect style="fill:url(//evil.test/x)"/>'],
    ["one in an attribute", '<rect filter="url(https://evil.test/x#a)"/>'],
    ["image-set", '<style>rect{fill:image-set("https://evil.test/x" 1x)}</style>'],
    ["a base address", '<g xml:base="https://evil.test/"/>'],
    ["an iframe", '<iframe src="https://evil.test"/>'],
    ["a comment that ends early", "<!--><script>evil()</script>-->"],
    ["a stylesheet instruction", '<?xml-stylesheet href="https://evil.test/x.css"?>'],
    ["a script inside a kept picture", `<image href="${data(svg("<script>evil()</script>"))}"/>`],
  ])("%s", (_, inside) => {
    const out = clean(inside);
    expect(decodeURIComponent(out)).not.toMatch(/evil|javascript|script/i);
  });

  test("text that looks like a script stays text", () => {
    expect(clean("<text>&lt;script&gt;1&lt;/script&gt;</text>")).toContain(
      "<text>&lt;script&gt;1&lt;/script&gt;</text>",
    );
    expect(clean("<desc><![CDATA[</desc><script>1</script>]]></desc>")).not.toContain("<script");
    expect(clean('<rect id="&quot;><script>"/>')).not.toContain("<script");
  });

  test("entities and characters XML can't have", () => {
    expect(
      cleanSvg(`<!DOCTYPE svg [<!ENTITY x "<script/>">]>${svg("<text>&x;</text>")}`),
    ).toContain("&amp;x;");
    expect(clean("<text>a&#1;b&constructor;</text>")).toContain("ab&amp;constructor;");
  });
});

describe("what stays", () => {
  test("shapes, gradients, filters, animation, and parts of the same file", () => {
    const out = clean(
      '<defs><linearGradient id="a"><stop offset="0" stop-color="red"/></linearGradient><path id="p" d="M0 0h1"/></defs>' +
        '<style>.b{fill:url(#a);stroke:red}</style><rect class="b" fill="url(#a)" transform="translate(1 2)"/>' +
        '<use xlink:href="#p"/><animate attributeName="x" to="5"/><metadata>c3Byb2NrZXQ=</metadata>',
      ' viewBox="0 0 2 2" width="2"',
    );
    for (const part of [
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2 2" width="2">',
      '<linearGradient id="a">',
      ".b{fill:url(#a);stroke:red}",
      'fill="url(#a)" transform="translate(1 2)"',
      '<use href="#p"/>',
      '<animate attributeName="x" to="5"/>',
      "<metadata>c3Byb2NrZXQ=</metadata>",
    ])
      expect(out).toContain(part);
    expect(cleanSvg(out)).toBe(out);
  });

  test("pictures inside the file, and SVGs inside those", () => {
    expect(clean('<image href="data:image/png;base64,AAAA"/>')).toContain(
      "data:image/png;base64,AAAA",
    );
    expect(decodeURIComponent(clean(`<image href="${data(svg('<rect id="in"/>'))}"/>`))).toContain(
      '<rect id="in"/>',
    );
  });
});

describe("files made to break things", () => {
  test("not an SVG", () => {
    for (const text of ["", "hello", "<html><script>1</script></html>", "<svg", "\0"])
      expect(cleanSvg(text) ?? "", text).not.toMatch(/script|html/);
    expect(cleanSvg("<html/>")).toBeUndefined();
  });

  test("nested too deep", () => {
    expect(cleanSvg(svg("<g>".repeat(100_000)))).toBeUndefined();
  });

  test("copies of copies of copies", () => {
    let inside = '<g id="a0"><rect/></g>';
    for (let i = 1; i < 30; i++)
      inside += `<g id="a${i}">${`<use href="#a${i - 1}"/>`.repeat(10)}</g>`;
    expect(clean(inside)).not.toContain("<use");
    expect(clean('<g id="a"><use href="#a"/></g>')).toContain("<use");
  });

  test("large files don't take long", () => {
    const start = performance.now();
    clean('<rect x="1" y="2" fill="url(#a)"/>'.repeat(50_000));
    clean(`<style>${"url(".repeat(20_000)}</style>`);
    clean(`<style>${"/*".repeat(50_000)}</style>`);
    clean("<".repeat(50_000));
    expect(performance.now() - start).toBeLessThan(5000);
  });
});
