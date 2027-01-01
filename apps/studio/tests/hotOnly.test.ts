import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vite-plus/test";

const root = new URL("../../../", import.meta.url);
const FOLDERS = ["apps/studio/src", "apps/site/src", "apps/docs/src", "packages/ui/src"];

// There is no `import.meta.hot` in production, so `hot?.dispose(subscribe(x))` never subscribes there.
test("nothing that has to happen in production is an argument of import.meta.hot", () => {
  const found = FOLDERS.flatMap((folder) =>
    readdirSync(new URL(folder, root), { recursive: true, encoding: "utf8" })
      .filter((file) => /\.tsx?$/.test(file))
      .flatMap((file) =>
        /import\.meta\.hot\?\.\w+\(\s*[\w.]+\(/.test(
          readFileSync(new URL(`${folder}/${file}`, root), "utf8"),
        )
          ? [`${folder}/${file}`]
          : [],
      ),
  );
  expect(found).toEqual([]);
});
