import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vite-plus/test";
vi.mock("../src/lib/account/activity.ts", () => ({ loadActivity: async () => ({ likes: [] }) }));

import { everything } from "../src/lib/account/everything.ts";

const STUDIO = "http://studio.test";
const FILES: Record<string, string> = {
  "project=1": "one",
  "project=2": "two",
  "project=1&team=t": "team's",
  "trash=x": "deleted",
  "share=s": "old",
};

function studio(files = FILES) {
  vi.stubGlobal("fetch", async (url: string) => {
    const query = new URL(url).search.slice(1);
    if (!query)
      return Response.json({
        projects: [
          { id: "1", name: "Game" },
          { id: "2", name: "ga/me" },
        ],
        trash: [{ id: "x", name: "Game" }],
        teamProjects: [{ id: "1", team: "t", name: "Game" }],
        shares: [{ id: "s", name: "Café" }],
        cloudVariables: { "1": { best: 7 } },
      });
    return files[query]
      ? new Response(files[query])
      : Response.json({ error: "Gone." }, { status: 404 });
  });
}
afterEach(() => vi.unstubAllGlobals());

it("puts every project and the rest in one zip", async () => {
  studio();
  const seen: string[] = [];
  const zip = await everything(STUDIO, { username: "sam" }, (n, of) => seen.push(`${n}/${of}`));
  expect(seen).toEqual(["0/5", "1/5", "2/5", "3/5", "4/5", "5/5"]);

  const folder = mkdtempSync(join(tmpdir(), "sprocket-"));
  writeFileSync(join(folder, "all.zip"), new Uint8Array(await zip.arrayBuffer()));
  // Checks every file's checksum too.
  execFileSync("python3", ["-I", "-m", "zipfile", "-t", join(folder, "all.zip")]);
  execFileSync("python3", ["-I", "-m", "zipfile", "-e", join(folder, "all.zip"), folder]);
  const read = (path: string) => readFileSync(join(folder, path), "utf8");
  expect(read("Projects/Game.sprocket")).toBe("one");
  expect(read("Projects/game 2.sprocket")).toBe("two");
  expect(read("Team projects/Game.sprocket")).toBe("team's");
  expect(read("Trash/Game.sprocket")).toBe("deleted");
  expect(read("Shared projects/Café.sprocket")).toBe("old");
  expect(JSON.parse(read("Account.json"))).toEqual({ username: "sam" });
  expect(JSON.parse(read("Sprocket Cloud.json")).cloudVariables).toEqual({ "1": { best: 7 } });
});

it("fails when a project is missing instead of leaving it out", async () => {
  studio({ ...FILES, "project=2": "" });
  await expect(everything(STUDIO, {}, () => {})).rejects.toThrow("Gone.");
});
