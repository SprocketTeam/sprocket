import type { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, test, vi } from "vite-plus/test";
import {
  COMMENT_LIMITS,
  COMMENT_REASONS,
  type CommentList,
  type CommentView,
} from "../src/lib/comments/comments.ts";
import {
  commentApproved,
  commentDataOf,
  deleteComment,
  GONE,
  keepComment,
  listComments,
  postComment,
  removeComment,
  reportComment,
  reportedComments,
  reportsHide,
  type Site,
} from "../src/lib/server/comments.ts";
import type { CommentAlert } from "../src/lib/server/staffAlert.ts";
import type { Checker } from "../src/lib/server/textCheck.ts";
import { decide, waitingTexts } from "../src/lib/server/textReview.ts";
import { addPerson, database } from "./database.ts";

const at = vi.hoisted(() => ({ d1: undefined as unknown }));

// The real `standingOf`, so these also say whether one query for many people agrees with it.
vi.mock("../src/lib/server/auth.ts", () => ({ auth: () => ({ $context: { adapter: null } }) }));
vi.mock("../src/lib/server/bans.ts", () => ({
  activeBan: async (_: unknown, id: string) => (bannedNow(id) ? { kind: "account" } : null),
}));
vi.mock("void/db", async (actual) => {
  const real = await actual<typeof import("void/db")>();
  const db = new Proxy({}, { get: (_, key) => Reflect.get(real.createDb(at.d1 as never), key) });
  return { ...real, db };
});
const { standingOf } = await import("../src/lib/server/standing.ts");

const SHARE = "abcdefghijkmnpqrstuv";
const NOW = Date.parse("2027-01-05T12:00:00Z");
const DAY = 24 * 60 * 60 * 1000;

let sqlite: DatabaseSync;
let site: Site & { now: number };
let shares: Record<string, { userId: string; comments: boolean }>;

const bannedNow = (id: string) =>
  !!sqlite
    .prepare("select 1 from ban where user_id = ? and kind = 'account' and lifted_at is null")
    .get(id);
const checker = (response: string | null): Checker => ({
  db: site.db,
  now: site.now,
  ask: async () => ({ response }),
});
const who = (id: string, staff = false) => ({ id, staff, username: id });
const post = (id: string, text = "Nice game", answer: string | null = "safe", share = SHARE) =>
  postComment(site, checker(answer), who(id), share, text);
async function posted(id: string, text?: string, answer?: string | null): Promise<CommentView> {
  const sent = await post(id, text, answer);
  if ("problem" in sent) throw new Error(sent.problem);
  site.now += 1000;
  return sent.comment;
}
const list = (id: string | null, cursor?: string | null) =>
  listComments(site, id === null ? null : who(id), SHARE, cursor);
const texts = (found: CommentList) =>
  found.state === "on" ? found.comments.map(({ text }) => text) : found.state;
const seen = async (id: string | null) => texts(await list(id));
const stateOf = (id: string) =>
  sqlite.prepare("select state from comment where id = ?").get(id)?.state;
const count = (table: string) => sqlite.prepare(`select count(*) as n from ${table}`).get()?.n;
const told = () => sqlite.prepare("select user_id, actor_id, comment_id from notification").all();
const report = (id: string, comment: string, reason: unknown = "adult") =>
  reportComment(site, who(id), comment, reason);
const review = async (approved: boolean) =>
  decide(
    site.db,
    (await waitingTexts(site.db))[0]!.id,
    approved,
    async () => "failed",
    (id) => commentApproved(site, id),
  );
const block = (by: string, blocked: string) =>
  sqlite.prepare("insert into block values (?, ?, 1)").run(by, blocked);
const ban = (id: string) =>
  sqlite
    .prepare("insert into ban values (?, ?, ?, 'account', 'Why', 1, null, null)")
    .run(`${id}.1`, id, id);
function join(id: string, role = "member") {
  sqlite.exec(
    "insert or ignore into organization (id, name, slug, status, created_at) values ('org', 'Org', 'org', 'approved', 1)",
  );
  sqlite
    .prepare(
      "insert into member (id, organization_id, user_id, role, created_at) values (?, 'org', ?, ?, 1)",
    )
    .run(id, id, role);
}

beforeEach(async () => {
  const made = await database();
  sqlite = made.sqlite;
  sqlite.exec("pragma foreign_keys = on");
  at.d1 = made.d1;
  shares = { [SHARE]: { userId: "owner", comments: true } };
  site = { db: made.db, standing: standingOf, share: async (id) => shares[id] ?? null, now: NOW };
  for (const id of ["owner", "ana", "ben", "cat", "dan", "eve"]) addPerson(sqlite, id);
  addPerson(sqlite, "tim", "teen");
  addPerson(sqlite, "kid", "child");
});

describe("who can read and write", () => {
  test("adults can, and nobody signed out, teen, child, organization member, or banned", async () => {
    await posted("ana", "Hello");
    join("ben");
    ban("cat");
    join("dan", "admin");
    expect(await list(null)).toEqual({ state: "signedOut" });
    for (const id of ["tim", "kid", "ben", "cat"]) {
      expect(await list(id), id).toEqual({ state: "none" });
      expect(await post(id), id).toEqual({ problem: expect.any(String) });
      expect(await report(id, "x"), id).toBe(GONE);
    }
    expect(await seen("dan")).toEqual(["Hello"]);
    expect(await seen("eve")).toEqual(["Hello"]);
    expect(count("comment")).toBe(1);
  });

  test("the comments of someone who is banned or joins an organization are gone meanwhile", async () => {
    await posted("ana", "Hello");
    ban("ana");
    expect(await seen("ben")).toEqual([]);
    sqlite.exec("update ban set lifted_at = 1");
    expect(await seen("ben")).toEqual(["Hello"]);
    join("ana");
    expect(await seen("ben")).toEqual([]);
  });

  test("off, a teen's project, a block, and an ended project all answer the same", async () => {
    const { id } = await posted("ana", "Hello");
    const off = async () => {
      expect(await list("ben")).toEqual({ state: "off" });
      expect(await post("ben")).toEqual({ problem: "Comments are off." });
      expect(await report("ben", id)).toBe(GONE);
    };
    shares[SHARE]!.comments = false;
    await off();
    shares[SHARE]!.comments = true;
    expect(await seen("ben")).toEqual(["Hello"]);
    shares[SHARE]!.userId = "tim";
    await off();
    shares[SHARE]!.userId = "owner";
    block("owner", "ben");
    await off();
    sqlite.exec("delete from block");
    block("ben", "owner");
    await off();
    sqlite.exec("delete from block");
    delete shares[SHARE];
    await off();
  });

  test("people who blocked each other don't see each other's comments", async () => {
    await posted("ana", "From Ana");
    await posted("ben", "From Ben");
    block("ana", "ben");
    expect(await seen("ana")).toEqual(["From Ana"]);
    expect(await seen("ben")).toEqual(["From Ben"]);
    expect(await seen("cat")).toEqual(["From Ben", "From Ana"]);
  });
});

describe("writing", () => {
  test("the text has to pass the word filter and the length", async () => {
    for (const text of ["", " \n ", "sh1t", "see evil.com", "a".repeat(501)])
      expect(await post("ana", text), text).toEqual({ problem: expect.any(String) });
    expect(count("comment")).toBe(0);
    expect((await posted("ana", " One\n\nline ")).text).toBe("One line");
  });

  test("a waiting one is only for its writer, and then it shows or loses its text", async () => {
    const first = await posted("ana", "Waiting text", "unsafe\nS10");
    expect(first).toMatchObject({ state: "waiting", mine: true });
    for (const id of ["owner", "ben"]) expect(await seen(id)).toEqual([]);
    expect(await list("ana")).toMatchObject({ comments: [{ state: "waiting" }] });
    expect(await waitingTexts(site.db)).toMatchObject([
      { kind: "comment", text: "Waiting text", reason: "S10", shareId: SHARE },
    ]);
    expect(await review(true)).toBeUndefined();
    expect(await seen("ben")).toEqual(["Waiting text"]);

    await posted("ana", "Bad text", null);
    expect(await review(false)).toBeUndefined();
    expect(await seen("ben")).toEqual(["Waiting text"]);
    expect(await list("ana")).toMatchObject({ comments: [{ state: "refused", text: "" }, {}] });
    expect(JSON.stringify(sqlite.prepare("select * from comment").all())).not.toContain("Bad");
    expect(await waitingTexts(site.db)).toEqual([]);
  });

  test("an answer about one that was deleted or already reviewed does nothing", async () => {
    const { id } = await posted("ana", "Bad", "unsafe\nS1");
    const reviewId = (await waitingTexts(site.db))[0]!.id;
    const answer = () =>
      decide(
        site.db,
        reviewId,
        true,
        async () => "failed",
        (comment) => commentApproved(site, comment),
      );
    await deleteComment(site, who("ana"), id);
    expect(await waitingTexts(site.db)).toEqual([]);
    expect(await answer()).toMatch(/already reviewed/);
    expect(count("comment")).toBe(0);
    expect(told()).toEqual([]);
  });

  test("one deleted while the check runs never shows, and its owner hears nothing", async () => {
    let say: (answer: unknown) => void = () => {};
    const slow: Checker = {
      db: site.db,
      now: NOW,
      ask: () => new Promise((resolve) => (say = resolve)),
    };
    const sending = postComment(site, slow, who("ana"), SHARE, "Hello");
    await vi.waitFor(async () => expect(await waitingTexts(site.db)).toHaveLength(1));
    const found = await list("ana");
    if (found.state !== "on") throw new Error("Comments are off.");
    await vi.waitFor(() => expect(count("ai_day")).toBe(3));
    await deleteComment(site, who("ana"), found.comments[0]!.id);
    say({ response: "safe" });
    expect(await sending).toMatchObject({ comment: { state: "waiting" } });
    expect(count("comment")).toBe(0);
    expect(told()).toEqual([]);
  });

  test("past the model's checks they wait, and five waiting is the most", async () => {
    sqlite.prepare("insert into ai_day values ('2027-01-05:ana', 10)").run();
    for (let i = 0; i < COMMENT_LIMITS.waiting; i++)
      expect((await posted("ana", `Number ${i}`)).state).toBe("waiting");
    expect(await post("ana")).toEqual({ problem: expect.stringMatching(/waiting for review/) });
    expect(await seen("ben")).toEqual([]);
  });

  test("a day has a limit that deleting doesn't undo", async () => {
    for (let i = 0; i < COMMENT_LIMITS.perDay; i++) {
      const { id } = await posted("ana", `Number ${i}`);
      await deleteComment(site, who("ana"), id);
    }
    expect(await post("ana")).toEqual({ problem: expect.stringMatching(/tomorrow/) });
    site.now += DAY;
    expect(await post("ana")).toHaveProperty("comment");
  });

  test("newest first, in pages, also with the same time", async () => {
    const insert = sqlite.prepare("insert into comment values (?, ?, 'ana', ?, 'shown', ?)");
    for (let i = 0; i < 45; i++)
      insert.run(`c${String(i).padStart(2, "0")}`, SHARE, `${i}`, NOW + Math.floor(i / 10));
    const all: string[] = [];
    let cursor: string | null = null;
    do {
      const page = await list("ben", cursor);
      if (page.state !== "on") throw new Error("Comments are off.");
      all.push(...page.comments.map(({ text }) => text));
      cursor = page.next;
    } while (cursor);
    expect(all).toEqual(Array.from({ length: 45 }, (_, i) => String(44 - i)));
  });

  test("a browser gets no account ids, emails, or names", async () => {
    sqlite.exec("update user set name = 'Real Name', id = 'secret-id' where id = 'ana'");
    await postComment(site, checker("safe"), { ...who("secret-id"), username: "ana" }, SHARE, "Hi");
    expect(JSON.stringify(await list("ben"))).not.toMatch(/secret-id|Real Name|example\.com/);
  });
});

describe("the owner's notification", () => {
  test("comes when it shows, and once", async () => {
    const { id } = await posted("ana");
    expect(told()).toEqual([{ user_id: "owner", actor_id: "ana", comment_id: id }]);
    await commentApproved(site, id);
    expect(told()).toHaveLength(1);
    await posted("owner", "Thanks");
    expect(told()).toHaveLength(1);
  });

  test("waits for staff, and a refused one never sends it", async () => {
    await posted("ana", "One", null);
    expect(told()).toEqual([]);
    await review(false);
    expect(told()).toEqual([]);
    await posted("ana", "Two", null);
    await review(true);
    expect(told()).toHaveLength(1);
  });

  test("isn't sent when comments went off, or its writer was banned or blocked meanwhile", async () => {
    const changes = [
      () => (shares[SHARE]!.comments = false),
      () => block("owner", "ana"),
      () => ban("ana"),
    ];
    for (const change of changes) {
      await posted("ana", "Hello", null);
      change();
      expect(await review(true)).toBeUndefined();
      expect(told()).toEqual([]);
      shares[SHARE]!.comments = true;
      sqlite.exec("delete from block; delete from ban");
    }
  });
});

describe("deleting", () => {
  test("the writer, the owner, and staff can, and a stranger can't tell that it's there", async () => {
    const { id } = await posted("ana");
    expect(await deleteComment(site, who("ben"), id)).toBe(GONE);
    expect(await deleteComment(site, who("ben"), "nothing")).toBe(GONE);
    expect(await list("ben")).toMatchObject({ comments: [{ canDelete: false }] });
    expect(await list("owner")).toMatchObject({ comments: [{ canDelete: true }] });
    await deleteComment(site, who("owner"), id);
    expect([count("comment"), count("notification")]).toEqual([0, 0]);

    await deleteComment(site, who("ana"), (await posted("ana")).id);
    expect(count("comment")).toBe(0);

    const third = await posted("ana", "Bad");
    expect(await deleteComment(site, who("eve", true), third.id)).toBeUndefined();
    expect(stateOf(third.id)).toBe("refused");
    expect(await seen("ben")).toEqual([]);
    expect(count("notification")).toBe(0);
  });

  test("the owner of another project can't, and nobody learns of a waiting one", async () => {
    shares.other = { userId: "ben", comments: true };
    const { id } = await posted("ana");
    expect(await deleteComment(site, who("ben"), id)).toBe(GONE);
    const waiting = await posted("ana", "Hello", null);
    expect(await deleteComment(site, who("owner"), waiting.id)).toBe(GONE);
    expect(stateOf(waiting.id)).toBe("waiting");
  });

  test("one with reports is gone for everyone but stays for staff", async () => {
    const { id } = await posted("ana", "Threat");
    await report("ben", id, "danger");
    await deleteComment(site, who("ana"), id);
    for (const person of ["ana", "ben", "owner"]) expect(await seen(person)).toEqual([]);
    expect(await deleteComment(site, who("ana"), id)).toBe(GONE);
    expect(await reportedComments(site.db)).toMatchObject([{ text: "Threat", state: "deleted" }]);
    await keepComment(site.db, id);
    expect([count("comment"), count("comment_report")]).toEqual([0, 0]);
  });
});

describe("reports", () => {
  test("how much hides one", () => {
    const times = (n: number, reason: string) => reportsHide(Array<string>(n).fill(reason));
    for (const reason of ["personal", "danger", "adult"])
      expect([times(2, reason), times(3, reason)]).toEqual([false, true]);
    expect([times(3, "scam"), times(4, "scam")]).toEqual([false, true]);
    expect([times(5, "bullying"), times(6, "bullying")]).toEqual([false, true]);
    expect([times(11, "other"), times(12, "other")]).toEqual([false, true]);
    expect(reportsHide(["adult", "adult", "bullying", "bullying"])).toBe(true);
    expect(COMMENT_REASONS.map(({ id }) => id)).not.toContain("copied");
  });

  test("the same person counts once", async () => {
    const { id } = await posted("ana");
    for (let i = 0; i < 4; i++) expect(await report("ben", id)).toBeUndefined();
    await report("cat", id);
    expect(count("comment_report")).toBe(2);
    expect(await list("ben")).toMatchObject({ comments: [{ state: "shown", reported: true }] });
    expect(await list("dan")).toMatchObject({ comments: [{ reported: false }] });
  });

  test("three hide it for all but its writer, and after Keep nobody can again", async () => {
    const { id } = await posted("ana", "Hello");
    for (const person of ["ben", "cat", "dan"]) await report(person, id);
    expect(await seen("eve")).toEqual([]);
    expect(await seen("owner")).toEqual([]);
    expect(await list("ana")).toMatchObject({ comments: [{ state: "hidden" }] });
    expect(await report("eve", id)).toBe(GONE);
    expect(await reportedComments(site.db)).toMatchObject([
      { state: "hidden", text: "Hello", reports: [{}, {}, {}] },
    ]);
    await keepComment(site.db, id);
    expect(await seen("eve")).toEqual(["Hello"]);
    expect(await reportedComments(site.db)).toEqual([]);
    for (const person of ["fay", "gus", "hal"]) {
      addPerson(sqlite, person);
      await report(person, id);
    }
    expect(stateOf(id)).toBe("shown");
    expect(await reportedComments(site.db)).toHaveLength(1);
    expect(told()).toHaveLength(1);
  });

  test("new accounts and unverified ones only reach staff", async () => {
    const { id } = await posted("ana");
    sqlite.exec(`update user set created_at = ${NOW - DAY} where id = 'ben'`);
    sqlite.exec("update user set email_verified = 0 where id = 'cat'");
    for (const person of ["ben", "cat", "dan", "eve"]) await report(person, id);
    expect(stateOf(id)).toBe("shown");
    expect(await reportedComments(site.db)).toMatchObject([{ reports: [{}, {}, {}, {}] }]);
  });

  test("staff hear about the first report, the first severe one, and one that hides it", async () => {
    const told: CommentAlert[] = [];
    site.tellStaff = async (alert) => void told.push(alert);
    const { id } = await posted("ana");
    await report("ben", id, "other");
    await report("ben", id, "danger");
    await report("cat", id, "language");
    expect(told).toEqual([{ level: "new", reason: "other" }]);
    addPerson(sqlite, "fay");
    addPerson(sqlite, "gus");
    for (const person of ["dan", "eve", "fay"]) await report(person, id, "danger");
    expect(told.slice(1)).toEqual([
      { level: "severe", reason: "danger" },
      { level: "hidden", reason: "danger" },
    ]);
  });

  test("small reports send ten emails a day, and severe ones still go out", async () => {
    const told: string[] = [];
    site.tellStaff = async ({ level }) => void told.push(level);
    for (let i = 0; i < 12; i++) {
      const { id } = await posted(["ana", "cat", "dan"][i % 3]!, `Comment ${i}`);
      await report("ben", id, "other");
    }
    expect(told).toEqual(Array(10).fill("new"));
    const { id } = await posted("ana", "Another");
    await report("ben", id, "danger");
    expect(told.at(-1)).toBe("severe");
  });

  test("a report counts when its email can't be sent", async () => {
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    site.tellStaff = () => Promise.reject(new Error("No mail today."));
    const { id } = await posted("ana");
    expect(await report("ben", id)).toBeUndefined();
    expect(count("comment_report")).toBe(1);
  });

  test("Remove takes the text away, and an unreported one can be removed too", async () => {
    const { id } = await posted("ana", "Bad");
    await report("ben", id);
    expect(await removeComment(site.db, id)).toBeUndefined();
    expect(stateOf(id)).toBe("refused");
    expect(await reportedComments(site.db)).toEqual([]);
    expect([count("comment_report"), count("notification")]).toEqual([0, 0]);
    expect(await removeComment(site.db, id)).toBe(GONE);
    expect(await keepComment(site.db, "nothing")).toBe(GONE);
  });

  test("it needs a reason that fits, someone else's comment, and a daily limit", async () => {
    const { id } = await posted("ana");
    for (const reason of ["copied", "nope", null])
      expect(await report("ben", id, reason)).toBeTruthy();
    expect(await report("ana", id)).toBe(GONE);
    expect(count("comment_report")).toBe(0);
    sqlite
      .prepare("insert into ai_day values ('2027-01-05:report:ben', ?)")
      .run(COMMENT_LIMITS.reportsPerDay);
    expect(await report("ben", id)).toMatch(/tomorrow/);
  });
});

test("Download My Data has what someone wrote and reported", async () => {
  const { id } = await posted("ana", "Mine");
  await report("ben", id);
  expect(await commentDataOf(site.db, "ana")).toMatchObject({
    comments: [{ shareId: SHARE, text: "Mine", state: "shown" }],
    reports: [],
  });
  expect(await commentDataOf(site.db, "ben")).toMatchObject({
    comments: [],
    reports: [{ commentId: id, reason: "adult" }],
  });
});
