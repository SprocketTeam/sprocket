import { expect, it } from "vite-plus/test";
import { isShown, MAX_BIO, readProfile } from "../src/lib/profile/profile.ts";

it("reads only what a profile can have", () => {
  expect(readProfile(null)).toEqual({
    color: "gray",
    bio: "",
    shown: null,
    projects: false,
    named: false,
  });
  expect(readProfile({ color: "constructor", bio: " a\n\n b ", shown: "yes" })).toEqual({
    color: "gray",
    bio: "a b",
    shown: null,
    projects: false,
    named: false,
  });
  expect(readProfile({ bio: "x".repeat(500) }).bio).toHaveLength(MAX_BIO);
});

it("lists projects only for someone who turned it on", () => {
  expect(readProfile({ projects: "yes" }).projects).toBe(false);
  expect(readProfile({ projects: true }).projects).toBe(true);
});

it("hides a teen's profile until they show it", () => {
  const profile = readProfile(null);
  expect(isShown(profile, false)).toBe(true);
  expect(isShown(profile, true)).toBe(false);
  expect(isShown({ ...profile, shown: true }, true)).toBe(true);
});
