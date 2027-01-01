import { describe, expect, test } from "vite-plus/test";
import { History, UNDO_BURST_MS, type HistoryEntry } from "../src/project/history.ts";
import { OldHistory } from "./oldHistory.ts";

function random(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const KEYS = ["", "", "prop:x", "prop:y"];
const GROUPS = ["", "g1", "g2", "g3"];
const DID = ["added", "deleted", "moved", "edited", undefined] as const;

type Both = { old: OldHistory<number>; now: History<number>; dropped: [number, number] };

function same({ old, now, dropped }: Both) {
  expect(now.stacks()).toEqual(old.stacks());
  expect(now.size).toEqual(old.size);
  expect(now.canUndo()).toBe(old.canUndo());
  expect(now.canRedo()).toBe(old.canRedo());
  expect(now.peekUndo()).toEqual(old.peekUndo());
  expect(now.peekRedo()).toEqual(old.peekRedo());
  expect(dropped[0]).toBe(dropped[1]);
  // The old list went out of date when an event joined the last step and only dropped redo.
  const fresh = new OldHistory<number>(Infinity);
  fresh.restore(old.stacks());
  expect(now.steps()).toEqual(fresh.steps());
}

function run(seed: number, steps: number) {
  const next = random(seed);
  const pick = <T>(list: readonly T[]) => list[Math.floor(next() * list.length)]!;
  const both: Both = {
    old: new OldHistory(Infinity),
    now: new History(Infinity),
    dropped: [0, 0],
  };
  both.old.onRedoDropped = () => both.dropped[0]++;
  both.now.onRedoDropped = () => both.dropped[1]++;
  // What applying each step to a document gives: both have to end at the same place.
  const docs: [number, number] = [0, 0];
  const apply = (at: 0 | 1, batch: HistoryEntry<number>[], way: "before" | "after") => {
    for (const entry of batch) if (entry.kind === "project") docs[at] = entry[way];
  };
  let time = 0;
  let value = 0;
  for (let i = 0; i < steps; i++) {
    time += Math.floor(next() * UNDO_BURST_MS * 1.5);
    const roll = next();
    if (roll < 0.35) {
      const edit = {
        label: `e${i}`,
        key: pick(KEYS),
        before: docs[0],
        after: ++value,
        at: time,
        chained: next() < 0.2,
      };
      both.old.pushProject(edit);
      both.now.pushProject(edit);
      docs[0] = docs[1] = value;
    } else if (roll < 0.55) {
      const args = [pick(["s1", "s2"]), pick(GROUPS), pick(DID)] as const;
      both.old.pushBlocks(...args);
      both.now.pushBlocks(...args);
    } else if (roll < 0.75) {
      const [a, b] = [both.old.takeUndo(), both.now.takeUndo()];
      expect(b).toEqual(a);
      apply(0, a, "before");
      apply(1, b, "before");
    } else if (roll < 0.92) {
      const [a, b] = [both.old.takeRedo(), both.now.takeRedo()];
      expect(b).toEqual(a);
      apply(0, a, "after");
      apply(1, b, "after");
    } else if (roll < 0.95) {
      const from = pick(["undo", "redo"] as const);
      const at = Math.floor(next() * both.old.stacks()[from].length);
      const [a, b] = [both.old.stacks()[from][at], both.now.stacks()[from][at]];
      if (a && b) {
        both.old.discard(a);
        both.now.discard(b);
      }
    } else if (roll < 0.97) {
      const gone = (e: HistoryEntry<number>) => e.kind === "blocks" && e.scriptId === "s1";
      both.old.forget(gone);
      both.now.forget(gone);
    } else if (roll < 0.99) {
      // Saved and put back, like a page reload in development.
      both.old.restore(structuredClone(both.old.stacks()));
      both.now.restore(structuredClone(both.now.stacks()));
    } else if (next() < 0.2) {
      both.old.clear();
      both.now.clear();
    }
    same(both);
    expect(docs[1]).toBe(docs[0]);
  }
}

describe("the history on ui-sdk's undo stack", () => {
  test("does what the old one did, for any order of edits, undos, and redos", () => {
    for (let seed = 1; seed <= 150; seed++) run(seed, 120);
  }, 60_000);

  test("keeps the last steps at the limit, and never half of a chained one", () => {
    const [old, now] = [new OldHistory<number>(5), new History<number>(5)];
    for (let i = 0; i < 40; i++) {
      const edit = { label: `e${i}`, before: i, after: i + 1, at: i, chained: i % 3 === 2 };
      old.pushProject(edit);
      now.pushProject(edit);
      expect(now.stacks().undo.slice(-5)).toEqual(old.stacks().undo);
      expect(now.steps().done.length).toBeLessThanOrEqual(5);
      expect(now.stacks().undo[0]!.chained).toBeUndefined();
    }
    let last = 40;
    for (let step = now.takeUndo(); step.length; step = now.takeUndo())
      for (const entry of step) {
        expect(entry.kind === "project" && entry.after).toBe(last);
        if (entry.kind === "project") last = entry.before;
      }
    expect(now.takeRedo()[0]).toMatchObject({ before: last });
  });

  test("an edit after an undo at the limit still undoes to the right place", () => {
    const now = new History<number>(3);
    for (let i = 0; i < 6; i++) now.pushProject({ label: "", before: i, after: i + 1, at: i });
    now.takeUndo();
    now.takeUndo();
    now.pushProject({ label: "", before: 4, after: 9, at: 9 });
    expect(now.takeUndo()).toMatchObject([{ before: 4, after: 9 }]);
    expect(now.takeUndo()).toMatchObject([{ before: 3, after: 4 }]);
    expect(now.takeUndo()).toEqual([]);
    expect(now.size).toEqual({ undo: 0, redo: 2 });
  });
});
