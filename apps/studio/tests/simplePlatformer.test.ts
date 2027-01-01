import { expect, test } from "vite-plus/test";
import { AppSession } from "../src/project/session.ts";
import { TEMPLATES } from "../src/project/templates.ts";

function open() {
  const errors: string[] = [];
  const session = new AppSession(TEMPLATES.find((t) => t.id === "simple-platformer")!.make(), {
    print: () => {},
    error: (node, _script, message) => errors.push(`${node.name}: ${message}`),
    info: (message) => errors.push(message),
  });
  session.run();
  const tick = (seconds: number) => {
    for (let i = 0; i < seconds * 60; i++) session.tick(1 / 60);
  };
  const id = (name: string) => session.idOf(name) ?? session.placedIdOf(name)!;
  const prop = (name: string, key: string) => session.prop(id(name), key);
  /** Puts the player at a node, or above it. */
  const goTo = (name: string, above = 0) => {
    session.setProp(id("Player"), "x", Number(prop(name, "x")));
    session.setProp(id("Player"), "y", Number(prop(name, "y")) - above);
  };
  const move = (by: number) => session.setProp(id("Player"), "x", Number(prop("Player", "x")) + by);
  tick(0.5);
  return { errors, tick, prop, goTo, move };
}

test("each coin counts once and goes away", () => {
  const { errors, tick, prop, goTo } = open();
  for (const [coin, count] of [
    ["Coin1", "1"],
    ["Coin1", "1"],
    ["Coin2", "2"],
  ] as const) {
    goTo(coin);
    tick(0.1);
    expect(prop(coin, "visible")).toBe(false);
    expect(prop("CoinCount", "text")).toBe(count);
  }
  expect(errors).toEqual([]);
});

test("landing on an enemy flattens it, and walking into one sends you back", () => {
  const { errors, tick, prop, goTo, move } = open();
  const start = Number(prop("Player", "x"));
  goTo("Enemy1", 40);
  tick(0.6);
  expect(prop("Enemy1", "animation")).toBe("flat");
  expect(prop("Enemy1", "visible")).toBe(false);
  expect(Number(prop("Player", "x"))).not.toBe(start);
  // Standing on the ground next to it, then in it.
  goTo("Enemy2", 0);
  move(-40);
  tick(0.3);
  move(40);
  tick(0.7);
  expect(prop("Enemy2", "visible")).toBe(true);
  expect(prop("Player", "x")).toBe(start);
  expect(errors).toEqual([]);
});

test("the flag wins, and says how many coins you have", () => {
  const { errors, tick, prop, goTo } = open();
  goTo("Coin1");
  tick(0.1);
  goTo("Flag");
  tick(0.1);
  expect(prop("WinMenu", "visible")).toBe(true);
  expect(prop("WinCoins", "text")).toBe("Coins: 1");
  expect(errors).toEqual([]);
});
