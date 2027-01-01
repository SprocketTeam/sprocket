import { expect, it } from "vite-plus/test";
import { shuffled, split } from "../src/lib/organizations/split.ts";

it("splits people into groups of nearly the same size, with everyone in one", () => {
  const people = Array.from({ length: 10 }, (_, i) => `p${i}`);
  const groups = split(shuffled(people), 4);
  expect(groups.map((group) => group.length)).toEqual([3, 3, 2, 2]);
  expect(new Set(groups.flat())).toEqual(new Set(people));
  expect(split([], 2)).toEqual([[], []]);
});
