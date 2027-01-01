import { expect, test } from "vite-plus/test";
import {
  cleanLine,
  hasContact,
  hasOutsideLink,
  hasRudeWord,
  isRudeName,
  publicTextProblem,
} from "../src/text.ts";

// What the simple version and Sprocket's own both do.

const OURS = "sprocket.ethen.net";

test("rude words", () => {
  for (const text of ["what the fuck", "SHIT", "fück", "sh1t"])
    expect(hasRudeWord(text)).toBe(true);
  for (const text of ["A class about grapes", "Scunthorpe", "", "455"])
    expect(hasRudeWord(text), text).toBe(false);
  expect(isRudeName("big_fuck")).toBe(true);
  expect(isRudeName("Pixel_Fox")).toBe(false);
});

test("addresses, except ours", () => {
  for (const text of ["https://evil.test/x", "www.example.com", "go to example.com"])
    expect(hasOutsideLink(text, OURS), text).toBe(true);
  for (const text of [`https://${OURS}/@ana`, `see ${OURS}`, "Mr. Fox", "v1.2.3"])
    expect(hasOutsideLink(text, OURS), text).toBe(false);
  expect(hasOutsideLink(`https://${OURS}.evil.com`, OURS)).toBe(true);
});

test("ways to reach someone", () => {
  for (const text of ["me@example.com", "(555) 123-4567", "discord.gg/abc"])
    expect(hasContact(text), text).toBe(true);
  for (const text of ["I make Discord bots", "2024 2025 2026", "Made 2026-12-23"])
    expect(hasContact(text), text).toBe(false);
});

test("one line without hidden characters", () => {
  expect(cleanLine("  a\n\tb\u202e  c ")).toBe("a b c");
});

test("says what's wrong", () => {
  expect(publicTextProblem("I like maps", "Your bio", OURS)).toBeUndefined();
  expect(publicTextProblem("shit", "Your bio", OURS)).toBe(
    "Your bio has a word that isn't allowed.",
  );
});
