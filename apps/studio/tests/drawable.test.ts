import { expect, test } from "vite-plus/test";
import { drawable } from "../src/project/drawable.ts";

test("an SVG loses its scripts, and other pictures and sounds are left alone", async () => {
  const svg = new Blob(['<svg onload="evil()"><script>evil()</script><rect width="1"/></svg>'], {
    type: "image/svg+xml;charset=utf-8",
  });
  const clean = await drawable(svg);
  expect(clean.type).toBe("image/svg+xml");
  expect(await clean.text()).toBe(
    '<svg xmlns="http://www.w3.org/2000/svg"><rect width="1"/></svg>',
  );
  for (const type of ["image/png", "audio/mpeg", "font/woff2"]) {
    const blob = new Blob(["x"], { type });
    expect(await drawable(blob)).toBe(blob);
  }
});

test("a page that says it's an asset can't open as one", async () => {
  for (const type of ["text/html", "application/xhtml+xml", "text/xml", ""])
    expect((await drawable(new Blob(["<script>1</script>"], { type }))).type).toBe(
      "application/octet-stream",
    );
});
