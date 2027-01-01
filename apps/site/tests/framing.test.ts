import { expect, test } from "vite-plus/test";
import { withoutFraming } from "../src/lib/server/framing.ts";

test("no page shows inside another site", async () => {
  const page = withoutFraming(
    new Response("<p>Hi</p>", {
      status: 404,
      headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
    }),
  );
  expect(page.headers.get("content-security-policy")).toBe("frame-ancestors 'none'");
  expect(page.headers.get("x-frame-options")).toBe("DENY");
  expect(page.headers.get("cache-control")).toBe("no-store");
  expect(page.status).toBe(404);
  expect(await page.text()).toBe("<p>Hi</p>");
});

test("other answers stay as they are", () => {
  const answer = Response.json({});
  expect(withoutFraming(answer)).toBe(answer);
});
