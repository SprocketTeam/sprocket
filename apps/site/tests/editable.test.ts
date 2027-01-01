import { expect, test } from "vite-plus/test";
import { editableProject } from "../src/lib/shared/editable.ts";

const file = (id: string) => ({ id, name: "Hop", type: null, bytes: 1, updatedAt: 0 });
const kept = {
  projects: [file("mine")],
  shared: ["mine", "ours", "gone"].map((projectId) => ({
    ...file(`share-${projectId}`),
    projectId,
  })),
  teams: [{ ...file("ours"), team: "t" }],
};

test("a shared copy opens its project only where it still is", () => {
  expect(editableProject(kept, "share-mine")).toEqual({ id: "mine" });
  expect(editableProject(kept, "share-ours")).toEqual({ id: "ours", team: "t" });
  // Moved to the trash, or only on a device.
  expect(editableProject(kept, "share-gone")).toBeNull();
  expect(editableProject(kept, "someone-elses")).toBeNull();
});
