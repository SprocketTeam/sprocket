import { b, check, registerExtension, types, type Extension } from "@sprocket/lang";
import { expect, test } from "vite-plus/test";

test("an extension's argument with options takes one of them, or computed text", () => {
  const extension: Extension = {
    id: "test.sizes",
    name: "Sizes",
    module: "@test/sizes",
    blocks: [
      {
        opcode: "order",
        kind: "statement",
        text: "order [SIZE]",
        doc: "Orders one.",
        args: { SIZE: { type: types.text, options: [{ label: "Large", value: "large" }] } },
        print: { code: "order({SIZE});" },
      },
    ],
    behaviors: { order: { run: () => {} } },
  } as unknown as Extension;
  registerExtension(extension);
  const run = (size: ReturnType<typeof b.text>) =>
    check(b.program({ scripts: [b.onStart([b.ext("test.sizes", "order", {}, [size])])] }));
  const size = b.text("large");
  expect(run(size).values.get(size.id)).toMatchObject({ kind: "options" });
  expect(run(size).diagnostics).toEqual([]);
  expect(run(b.op(b.text("lar"), "+", b.text("ge"))).diagnostics).toEqual([]);
  expect(run(b.text("huge")).diagnostics[0]!.message).toBe(
    "`size` can't be `huge`. It can be `large`.",
  );
});
