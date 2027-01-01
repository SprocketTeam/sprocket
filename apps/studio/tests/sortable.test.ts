import { expect, test } from "vite-plus/test";
import { movedItem } from "@sprocket/ui/chrome/sortable";
import { moveItem } from "../src/editor/panels/inspector/arrayPage.ts";

test("finds where an item went, both ways", () => {
  const keys = ["a", "b", "c", "d"];
  for (let from = 0; from < 4; from++)
    for (let to = 0; to < 4; to++) {
      const after = moveItem(keys, from, to);
      const moved = movedItem(keys, after);
      if (from === to) expect(moved).toBeNull();
      else expect(moveItem(keys, moved!.from, moved!.to)).toEqual(after);
    }
});
