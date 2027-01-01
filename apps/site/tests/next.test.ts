import { expect, it } from "vite-plus/test";
import { safeNext } from "../src/lib/account/client.ts";

const next = (address: string | null) => safeNext(address, "http://localhost:3000", "/start");

it("goes on to the site, the studio, and the docs", () => {
  expect(next("/cloud?a=b+c&d=%20#top")).toBe("/cloud?a=b+c&d=%20#top");
  expect(next("http://localhost:3000/cloud")).toBe("/cloud");
  expect(next("http://localhost:3001/?open=new")).toBe("http://localhost:3001/?open=new");
  expect(next("http://localhost:3002/docs")).toBe("http://localhost:3002/docs");
});

it("never goes anywhere else", () => {
  for (const address of [
    null,
    "",
    "//evil.example",
    "/\\evil.example",
    "\\\\evil.example",
    "/\t/evil.example",
    "https://evil.example",
    "http://localhost:3000@evil.example",
    "javascript:alert(1)",
    "data:text/html,x",
    "http://[",
  ])
    expect(next(address), String(address)).toBe("/start");
});
