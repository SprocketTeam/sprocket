import { describe, expect, it } from "vite-plus/test";
import { EMPTY_TRAIL, step, visit, type Place } from "./placeTrail.ts";

const at = (scene: string, tab: string | null = null): Place => ({ scene, tab });

describe("recent places", () => {
  it("drops the places ahead when going somewhere new", () => {
    let trail = visit(visit(visit(EMPTY_TRAIL, at("a")), at("b")), at("c"));
    trail = { ...trail, at: 0 };
    trail = visit(trail, at("d"));
    expect(trail.places.map((p) => p.scene)).toEqual(["a", "d"]);
    expect(trail.at).toBe(1);
  });

  it("ignores staying put and merges one step's changes", () => {
    let trail = visit(EMPTY_TRAIL, at("a"));
    expect(visit(trail, at("a"))).toBe(trail);
    trail = visit(trail, at("b"));
    trail = visit(trail, at("b", "scene"), true);
    expect(trail.places).toEqual([at("a"), at("b", "scene")]);
  });

  it("keeps at most the newest places", () => {
    let trail = EMPTY_TRAIL;
    for (const s of ["a", "b", "c", "d"]) trail = visit(trail, at(s), false, 3);
    expect(trail.places.map((p) => p.scene)).toEqual(["b", "c", "d"]);
  });

  it("skips places that can't be reached", () => {
    const trail = { places: [at("a"), at("gone"), at("c")], at: 2 };
    expect(step(trail, -1, (p) => p.scene !== "gone")).toBe(0);
    expect(step(trail, 1, () => true)).toBeNull();
  });
});
