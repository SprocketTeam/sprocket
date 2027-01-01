import { expect, test } from "vite-plus/test";
import { toForum } from "../src/lib/server/forum.ts";

test("the forum's address goes to GitHub Discussions, and no other one does", () => {
  const forum = toForum({ url: "https://forum.sprocket.ethen.net/anything?a=b" });
  expect(forum?.status).toBe(302);
  expect(forum?.headers.get("location")).toBe(
    "https://github.com/SprocketTeam/sprocket/discussions",
  );
  for (const host of ["sprocket.ethen.net", "localhost:3000", "forum.example.com"])
    expect(toForum({ url: `https://${host}/` })).toBeNull();
});
