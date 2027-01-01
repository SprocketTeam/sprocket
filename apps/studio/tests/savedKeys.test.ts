import { b, types } from "@sprocket/lang";
import { describe, expect, test } from "vite-plus/test";
import type { Project } from "../src/project/model.ts";
import { renameVariable } from "../src/project/refactor.ts";
import { movedSavedKeys } from "../src/project/savedKeys.ts";

const best = { ...b.let("best", b.num(0), types.number), saved: true };
const project = (name: string, program = b.program({ globals: [best] })) =>
  ({ scenes: [], files: [{ id: "s1", name, program }] }) as unknown as Project;

describe("saved variable keys", () => {
  const before = project("Player");

  test("renaming a saved variable moves its key", () => {
    const after = project("Player", renameVariable(before.files![0]!.program, "best", "top"));
    expect(movedSavedKeys(before, after)).toEqual([["$saved:Player.best", "$saved:Player.top"]]);
  });

  test("renaming its script moves its key", () => {
    expect(movedSavedKeys(before, project("Hero"))).toEqual([
      ["$saved:Player.best", "$saved:Hero.best"],
    ]);
  });

  test("other edits move nothing", () => {
    expect(movedSavedKeys(before, project("Player"))).toEqual([]);
  });
});
