import { expect, test } from "vite-plus/test";
import { createClient } from "../src/extensions/client.ts";

test("a workspace that arrives before the first call isn't replaced by an older one", async () => {
  const client = createClient(() => {});
  const seen: ({ id: string } | null)[] = [];
  // A built-in starting on a lesson link: the host queues the workspace before activate runs.
  queueMicrotask(() => client.receive({ type: "workspace", workspace: { id: "lesson" } }));
  client.api.workspace.onDidChange((w) => seen.push(w));
  await Promise.resolve();
  await Promise.resolve();
  expect(seen.at(-1)).toEqual({ id: "lesson" });
});
