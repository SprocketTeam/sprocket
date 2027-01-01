import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  checkDomain,
  claimDomain,
  createAccounts,
  mayLink,
  mayMakeAccount,
  newSetupLink,
  providerOpen,
  recordFor,
  ssoSignedIn,
} from "../src/lib/server/orgAccounts.ts";
import { managedOf, removePeople } from "../src/lib/server/managed.ts";
import { linkOrganization } from "../src/lib/server/setupLink.ts";
import { hashOf } from "../src/lib/server/secrets.ts";
import { NOW, world, type World } from "./people.ts";
import { school, signsIn, singleSignOn } from "./school.ts";

const now = vi.hoisted(() => ({ world: null as World | null }));
vi.mock("void/db", async (original) => {
  const real = await original<typeof import("void/db")>();
  return Object.defineProperty({ ...real }, "db", { get: () => now.world!.db });
});

let w: World;
let s: ReturnType<typeof school>;
const world0 = {
  room: async () => 10,
  closed: async () => false,
  refused: async (email: string) => email.startsWith("banned"),
};

beforeEach(async () => {
  w = await world("owner", "admin", "teacher", "sam", "pat");
  now.world = w;
  s = school(w);
  s.join("owner", "owner");
  s.join("admin", "admin");
  s.join("teacher", "instructor");
  s.join("sam");
});

const make = (emails: string[], who = "admin", role: "member" | "owner" = "member", more = {}) =>
  createAccounts(w.db, who, "school", emails, role, { ...world0, ...more }, NOW);
const members = () => w.all("select user_id from member order by 1").map((row) => row.user_id);

describe("accounts that an admin makes", () => {
  it("say who manages them on the page of their first link, and only there", async () => {
    const [made] = await make(["new@school.edu"]);
    expect(await linkOrganization(w.db, made!.secret!, NOW)).toBe("school");
    expect(await linkOrganization(w.db, made!.secret!, NOW + 8 * 24 * 60 * 60 * 1000)).toBeNull();
    expect(await linkOrganization(w.db, "x".repeat(43), NOW)).toBeNull();
    // Someone's own account that joined isn't managed like that.
    w.run("update managed_account set origin = 'personal'");
    expect(await linkOrganization(w.db, made!.secret!, NOW)).toBeNull();
  });

  it("are on the verified domain, managed, and have no name or age", async () => {
    const made = await make([
      " New@School.edu ",
      "new@school.edu",
      "a@else.edu",
      "sam@school.edu",
      "banned@school.edu",
      "x",
    ]);
    expect(made.map(({ email, problem }) => [email, !!problem])).toEqual([
      ["new@school.edu", false],
      ["a@else.edu", true],
      ["sam@school.edu", true],
      ["banned@school.edu", true],
      ["x", true],
    ]);
    const [row] = w.all("select * from user where email = 'new@school.edu'");
    expect(row).toMatchObject({ name: "", age_group: null, email_verified: 1 });
    expect(await managedOf(w.db, String(row!.id))).toMatchObject({ origin: "organization" });
    expect(members()).toContain(row!.id);
    // Only its hash is kept.
    expect(w.all("select identifier from verification")).toEqual([
      { identifier: `email-reset:${await hashOf(made[0]!.secret!)}` },
    ]);
  });

  it("need an admin, an approved organization, a verified domain, and room", async () => {
    for (const who of ["teacher", "sam"])
      await expect(make(["n@school.edu"], who)).rejects.toThrow("admins");
    await expect(make(["n@school.edu"], "pat")).rejects.toThrow("no organization here");
    await expect(make(["n@school.edu"], "admin", "owner")).rejects.toThrow("another role");
    await expect(
      make(["n@school.edu"], "admin", "member", { room: async () => 0 }),
    ).rejects.toThrow("room");
    await expect(
      make(["n@school.edu"], "admin", "member", { closed: async () => true }),
    ).rejects.toThrow("paused");
    w.run("update organization set status = 'pending'");
    await expect(make(["n@school.edu"])).rejects.toThrow("approved");
    w.run("update organization set status = 'approved'");
    w.run("update org_domain set verified_at = null");
    await expect(make(["n@school.edu"])).rejects.toThrow("Verify");
  });

  it("get a new link only until someone can sign in to them", async () => {
    const [made] = await make(["new@school.edu"]);
    const id = String(w.all("select id from user where email = 'new@school.edu'")[0]!.id);
    const next = await newSetupLink(w.db, "admin", "school", id, NOW);
    expect(next).not.toBe(made!.secret);
    expect(w.all("select * from verification")).toHaveLength(1);
    await expect(newSetupLink(w.db, "teacher", "school", id, NOW)).rejects.toThrow("admins");
    signsIn(w, id);
    await expect(newSetupLink(w.db, "admin", "school", id, NOW)).rejects.toThrow(
      "a way to sign in",
    );
    // Never into an account that was someone's own.
    s.join("pat", "member", "personal");
    await expect(newSetupLink(w.db, "admin", "school", "pat", NOW)).rejects.toThrow("Pick someone");
  });
});

describe("a domain", () => {
  it("counts after its record is there, for one organization", async () => {
    await claimDomain(w.db, "admin", "school", "https://New.edu/x");
    const token = () =>
      String(w.all("select token from org_domain where organization_id = 'school'")[0]!.token);
    const asked: string[] = [];
    const lookUp = (answers: string[]) => async (name: string) => {
      asked.push(name);
      return answers;
    };
    await expect(checkDomain(w.db, "admin", "school", lookUp(["x"]), NOW)).rejects.toThrow(
      "isn't there yet",
    );
    await expect(checkDomain(w.db, "teacher", "school", lookUp([token()]), NOW)).rejects.toThrow(
      "admins",
    );
    expect(asked).toEqual([recordFor("new.edu")]);
    await checkDomain(w.db, "admin", "school", lookUp([token()]), NOW);
    expect(w.all("select verified_at from org_domain")).toEqual([{ verified_at: NOW }]);
    // Another one starts over.
    await claimDomain(w.db, "admin", "school", "other.edu");
    expect(w.all("select verified_at from org_domain")).toEqual([{ verified_at: null }]);
    school(w, "club", "other.edu");
    await expect(checkDomain(w.db, "admin", "school", lookUp([token()]), NOW)).rejects.toThrow(
      "Another organization",
    );
  });
});

describe("single sign-on", () => {
  const P = "org-school";
  beforeEach(() => singleSignOn(w, "school"));

  it("makes accounts only on its own verified domain, while it's approved", async () => {
    expect(await mayMakeAccount(w.db, P, "n@school.edu")).toBe(true);
    expect(await mayMakeAccount(w.db, P, "n@sub.school.edu")).toBe(true);
    for (const email of ["n@gmail.com", "n@notschool.edu", "n@school.edu.evil.com"])
      expect(await mayMakeAccount(w.db, P, email), email).toBe(false);
    w.run("update organization set status = 'suspended'");
    expect([await mayMakeAccount(w.db, P, "n@school.edu"), await providerOpen(w.db, P)]).toEqual([
      false,
      false,
    ]);
  });

  it("never gets into an account that the organization doesn't manage", async () => {
    signsIn(w, "pat");
    expect(await mayLink(w.db, P, "pat")).toBe(false);
    expect(await mayLink(w.db, "google", "pat")).toBe(true);
    expect(await mayLink(w.db, P, "sam")).toBe(true);
    const club = school(w, "club");
    club.join("pat", "member", "personal");
    expect(await mayLink(w.db, P, "pat")).toBe(false);
    // An owner's account is their own.
    expect(await mayLink(w.db, P, "owner")).toBe(false);
  });

  it("adds a new account, and doesn't bring back someone who left", async () => {
    w.run(
      "insert into invitation (id, organization_id, email, role, status, expires_at, created_at, inviter_id) values ('i', 'school', 'pat@example.com', 'instructor', 'pending', ?, 1, 'admin')",
      NOW + 1000,
    );
    const pat = { id: "pat", email: "pat@example.com" };
    await ssoSignedIn(w.db, P, pat, NOW);
    await ssoSignedIn(w.db, P, pat, NOW);
    expect(w.all("select role from member where user_id = 'pat'")).toEqual([
      { role: "instructor" },
    ]);
    expect(await managedOf(w.db, "pat")).toMatchObject({ origin: "organization" });
    await removePeople(w.db, "admin", "school", ["pat"], NOW);
    await ssoSignedIn(w.db, P, pat, NOW);
    expect(members()).not.toContain("pat");
  });
});
