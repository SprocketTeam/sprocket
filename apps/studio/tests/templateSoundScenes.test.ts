import { expect, test } from "vite-plus/test";
import { allNodes } from "../src/project/model.ts";
import { soundItems } from "../src/project/sounds.ts";
import { TEMPLATES } from "../src/project/templates.ts";

test.each(TEMPLATES.map((t) => [t.id, t] as const))(
  "in the %s template, effects play on when the scene changes, and music doesn't",
  (_, template) => {
    for (const { root } of template.make().scenes)
      for (const node of root ? allNodes(root) : [])
        for (const { name, bus, loop, sceneOnly } of soundItems(node.props["audio.sounds"]))
          expect(sceneOnly, `${node.name}: ${name}`).toBe(loop || bus === "Music");
  },
);
