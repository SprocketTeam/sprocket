import { describe, expect, test } from "vite-plus/test";
import { alertMail, commentMail, readAlert } from "../src/lib/server/staffAlert.ts";

const ALERT = {
  level: "hidden",
  name: "My Game",
  reason: "adult",
  counts: { adult: 3, scam: 1, unknown: 4 },
  views: 12,
};
const mail = (change: object = {}) =>
  alertMail(readAlert({ ...ALERT, ...change })!, "https://sprocket.test");

describe("the email to staff", () => {
  test("says what happened, how many reports there are, and where to look", () => {
    const { subject, text } = mail();
    expect(subject).toBe("Reports hid a shared project");
    expect(text).toContain("Project: My Game");
    expect(text).toContain("Reports waiting: 4");
    expect(text).toContain("- It has inappropriate, gory, or very violent content: 3");
    expect(text).toContain("https://sprocket.test/dashboard/staff/reports");
    expect(mail({ level: "severe" }).text).toContain("People can still open it.");
  });

  test("has no text from the person who reported it", () => {
    expect(mail({ details: "evil.example" }).text).not.toContain("evil");
  });

  test("a name can't bring a link or a new line", () => {
    expect(mail({ name: "Win at evil.example.com/x" }).text).not.toContain("evil");
    expect(mail({ name: "A\nReports waiting: 0" }).text).not.toContain("\nReports waiting: 0");
  });

  test("anything else isn't an alert", () => {
    for (const body of [null, "x", {}, { ...ALERT, level: "x" }, { ...ALERT, reason: "x" }])
      expect(readAlert(body)).toBeNull();
    expect(readAlert({ ...ALERT, name: 5 })).toBeNull();
    expect(readAlert({ ...ALERT, counts: null, views: -1 })).toMatchObject({
      counts: [],
      views: 0,
    });
  });
});

test("the email about a comment has the reason and the page, and says it's hidden only when it is", () => {
  const hidden = commentMail({ level: "hidden", reason: "adult" }, "https://sprocket.test");
  expect(hidden.subject).toBe("Reports hid a comment");
  expect(hidden.text).toContain("It has inappropriate, gory, or very violent content");
  expect(hidden.text).toContain("https://sprocket.test/dashboard/staff/reports");
  const severe = commentMail({ level: "severe", reason: "adult" }, "https://sprocket.test");
  expect(severe.text).toContain("People can still see it.");
});
