import { afterEach, expect, test, vi } from "vite-plus/test";

const here = { onLine: true, platform: "", userAgent: "" };
vi.stubGlobal("navigator", here);
const { cloudList, emptyList, loadCloudProjects } =
  await import("../src/editor/projects/projectBrowser.ts");
afterEach(() => vi.unstubAllGlobals());

test("an empty list only says there are no matches after a search", () => {
  expect(emptyList("", 0, 0)).toBe("none");
  // With teams, each place says it's empty.
  expect(emptyList("", 0, 2)).toBeNull();
  expect(emptyList("cat", 0, 2)).toBe("noMatches");
  expect(emptyList("cat", 1, 0)).toBeNull();
});

test("keeps what it knows while it loads again, also an empty list", async () => {
  const answers: ((response: Response) => void)[] = [];
  vi.stubGlobal("navigator", here);
  vi.stubGlobal("fetch", () => new Promise<Response>((done) => answers.push(done)));
  const first = loadCloudProjects();
  expect(cloudList.get()).toEqual({ state: "loading" });
  await vi.waitFor(() => expect(answers).toHaveLength(1));
  answers[0]!(Response.json({ projects: [] }));
  await first;
  expect(cloudList.get()).toEqual({ state: "ready", projects: [] });
  // Two switches before the first one answers.
  void loadCloudProjects();
  void loadCloudProjects();
  expect(cloudList.get()).toEqual({ state: "loading", projects: [] });
});
