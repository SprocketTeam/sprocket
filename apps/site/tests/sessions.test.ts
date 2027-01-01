import { expect, it } from "vite-plus/test";
import { Browser, Site } from "./account.ts";

it("signs out every device at once, and never only the others", async () => {
  const site = new Site();
  const [mine, theirs] = [new Browser(site), new Browser(site)];
  await mine.signUp("ada");
  await theirs.signIn("ada");
  const [{ token }] = site.get("session") as [{ token: string }];
  expect((await theirs.post("/revoke-other-sessions")).status).toBe(404);
  expect((await theirs.post("/revoke-session", { token })).status).toBe(404);
  expect((await theirs.fetch("/list-sessions")).status).toBe(404);
  expect(await mine.session()).not.toBeNull();
  expect((await theirs.post("/revoke-sessions")).status).toBe(200);
  expect(site.get("session")).toEqual([]);
  expect(await mine.session()).toBeNull();
  expect(await theirs.session()).toBeNull();
});
