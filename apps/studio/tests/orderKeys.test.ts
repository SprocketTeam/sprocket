import fc from "fast-check";
import { describe, expect, test } from "vite-plus/test";
import { compareOrder, isOrderKey, keyBetween, orderKeys } from "../src/project/git/order.ts";

const known = (ids: string[], keys: string[]) => (id: string) => keys[ids.indexOf(id)];
const sorted = (ids: string[], keys: string[]) =>
  ids
    .map((id, i) => ({ id, order: keys[i]! }))
    .sort(compareOrder)
    .map((x) => x.id);

describe("order keys", () => {
  test("there's always a key between two others", () => {
    fc.assert(
      fc.property(fc.array(fc.nat(), { maxLength: 200 }), (spots) => {
        const keys: string[] = [];
        for (const spot of spots) {
          const at = spot % (keys.length + 1);
          const key = keyBetween(keys[at - 1], keys[at]);
          expect(isOrderKey(key)).toBe(true);
          if (at > 0) expect(key > keys[at - 1]!).toBe(true);
          if (at < keys.length) expect(key < keys[at]!).toBe(true);
          keys.splice(at, 0, key);
        }
      }),
    );
  });

  test("adding at one end keeps keys short", () => {
    let [first, last] = [keyBetween(undefined, undefined), keyBetween(undefined, undefined)];
    for (let i = 0; i < 5000; i++) {
      first = keyBetween(undefined, first);
      last = keyBetween(last, undefined);
    }
    expect(first.length).toBeLessThan(6);
    expect(last.length).toBeLessThan(6);
  });

  test("any new order sorts right, and writing it again changes nothing", () => {
    const list = fc.uniqueArray(fc.constantFrom(..."a b c d e f g h i j k l m".split(" ")), {
      maxLength: 12,
    });
    fc.assert(
      fc.property(list, list, (before, after) => {
        const old = orderKeys(before);
        const keys = orderKeys(after, known(before, old));
        expect(sorted(after, keys)).toEqual(after);
        expect(orderKeys(after, known(before, old), known(after, keys))).toEqual(keys);
        expect(orderKeys(before, known(before, old), known(after, keys))).toEqual(old);
      }),
    );
  });

  test("inserting or moving one changes only that one's key", () => {
    const ids = ["a", "b", "c", "d", "e"];
    const keys = orderKeys(ids);
    const inserted = orderKeys(["a", "b", "x", "c", "d", "e"], known(ids, keys));
    expect(inserted.filter((k) => !keys.includes(k))).toHaveLength(1);
    const moved = orderKeys(["e", "a", "b", "c", "d"], known(ids, keys));
    expect(moved.slice(1)).toEqual(keys.slice(0, 4));
  });

  test("equal keys sort by id, and make room when something goes between them", () => {
    const same = () => "a5";
    expect(orderKeys(["a", "b"], same)).toEqual(["a5", "a5"]);
    const keys = orderKeys(["a", "x", "b"], (id) => (id === "x" ? undefined : "a5"));
    expect(keys[0]).toBe("a5");
    expect(sorted(["a", "x", "b"], keys)).toEqual(["a", "x", "b"]);
  });

  test("keys that aren't keys get new ones", () => {
    expect(
      sorted(
        ["a", "b", "c"],
        orderKeys(["a", "b", "c"], () => "~~"),
      ),
    ).toEqual(["a", "b", "c"]);
    for (const bad of ["", "a", "a00", "!", "b0", 4, undefined])
      expect(isOrderKey(bad)).toBe(false);
  });
});
