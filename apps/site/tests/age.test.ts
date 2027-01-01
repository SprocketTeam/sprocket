import { describe, expect, it } from "vite-plus/test";
import { ageCookie, ageInYears, readAgeCookie, verdictFor } from "../src/lib/server/age.ts";

const today = new Date(Date.UTC(2026, 10, 28));

describe("age screen", () => {
  it("counts the birth month as not yet passed", () => {
    expect(ageInYears(2013, 10, today)).toBe(13);
    expect(ageInYears(2013, 11, today)).toBe(12);
    expect(ageInYears(2013, 12, today)).toBe(12);
    expect(verdictFor(2013, 10, today)).toBe("teen");
    expect(verdictFor(2013, 11, today)).toBe("under");
    expect(verdictFor(2008, 11, today)).toBe("teen");
    expect(verdictFor(2008, 10, today)).toBe("adult");
  });

  it("reads back only cookies it sealed that haven't expired", async () => {
    const now = today.getTime();
    const header = (await ageCookie("secret", { verdict: "adult" }, now, true)).split(";")[0];
    expect(await readAgeCookie("secret", header, now)).toEqual({ verdict: "adult" });
    expect(await readAgeCookie("other", header, now)).toBeUndefined();
    expect(await readAgeCookie("secret", header, now + 2 * 60 * 60 * 1000)).toBeUndefined();
    const value = header.split("=")[1]!;
    expect(value).toMatch(/^[\w-]+$/);
    const flipped = value.slice(0, -2) + (value.at(-2) === "A" ? "B" : "A") + value.at(-1);
    expect(await readAgeCookie("secret", `sprocket-ag=${flipped}`, now)).toBeUndefined();
    expect(await readAgeCookie("secret", "sprocket-ag=adult.9999999999.AAAA", now)).toBeUndefined();
    const under = (await ageCookie("secret", { verdict: "under" }, now, true)).split(";")[0];
    expect(await readAgeCookie("secret", under, now)).toEqual({ verdict: "under" });
    const answer = { verdict: "teen", adultFrom: "2031-06" } as const;
    const teen = (await ageCookie("secret", answer, now, true)).split(";")[0];
    expect(await readAgeCookie("secret", teen, now)).toEqual(answer);
  });
});
