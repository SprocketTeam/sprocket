import { createHash } from "node:crypto";
import { describe, expect, it } from "vite-plus/test";
import { challengeOf, newVerifier } from "../src/account/pkce.ts";

describe("desktop sign-in challenge", () => {
  it("is the base64url SHA-256 of a fresh verifier", async () => {
    const verifier = newVerifier();
    expect(verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(newVerifier()).not.toBe(verifier);
    const challenge = await challengeOf(verifier);
    expect(challenge).toBe(createHash("sha256").update(verifier).digest("base64url"));
    expect(challenge).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });
});
