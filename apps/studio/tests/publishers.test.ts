import { expect, test } from "vite-plus/test";
import { publicAddress, readPublishers } from "../src/extensions/publishers.ts";

test("only a public address is asked about", () => {
  const file = "https://example.org/dice.ts";
  expect(publicAddress(file)).toBe(file);
  for (const url of [
    undefined,
    "dice.ts",
    "/extensions/dice.ts",
    "http://example.org/dice.ts",
    "https://localhost:5173/dice.ts",
    "https://192.168.1.4/dice.ts",
    "https://nas.local/dice.ts",
    "https://example.org/dice.ts?key=secret",
    "https://me:secret@example.org/dice.ts",
  ])
    expect(publicAddress(url), url).toBeUndefined();
});

test("an answer that isn't as expected has nobody in it", () => {
  const url = "https://example.org/dice.ts";
  expect(
    readPublishers({ [url]: { username: "ana", name: "Ana", badge: "verified" } }).get(url),
  ).toEqual({
    username: "ana",
    name: "Ana",
    badge: "verified",
  });
  expect(readPublishers({ [url]: { username: "ana", badge: "owner" } }).get(url)).toEqual({
    username: "ana",
    name: null,
    badge: null,
  });
  for (const answer of [null, "no", [], { [url]: null }, { [url]: { username: 4 } }])
    expect(readPublishers(answer).size).toBe(0);
});
