import type { KeptInCloud } from "@sprocket/course";
import { expect, test } from "vite-plus/test";
import { bytesOfKinds, KINDS, readKind, readQuery, writeQuery } from "../src/lib/cloud/kinds.ts";

const project = (type: "app" | "game" | null, bytes: number) => ({
  id: "p",
  name: "Hop",
  type,
  bytes,
  updatedAt: 0,
});

test("the parts of someone's storage add up, with projects from before types were kept", () => {
  const kept: KeptInCloud = {
    projects: [project("game", 5), project("game", 6), project("app", 7), project(null, 8)],
    shared: [{ ...project(null, 9), projectId: "p" }],
    teams: [{ ...project("app", 10), team: "t" }],
  };
  // 5 of the reserve is empty, and the other team is full.
  const reserves = [
    { team: "t", bytes: 15, used: 10 },
    { team: "u", bytes: 3, used: 4 },
  ];
  expect(bytesOfKinds(kept, { trash: 11, reserves })).toEqual({
    games: 11,
    apps: 7,
    other: 8,
    shared: 9,
    teams: 15,
    trash: 11,
  });
});

test("only the kinds there are can be in the address", () => {
  expect(KINDS.map(({ id }) => readKind(id))).toEqual(KINDS.map(({ id }) => id));
  expect([readKind("everything"), readKind(undefined), readKind(["trash"])]).toEqual([
    undefined,
    undefined,
    undefined,
  ]);
});

test("a search keeps its kind and its words in the address", () => {
  expect(readQuery("type:shared my game")).toEqual({ kind: "shared", text: "my game" });
  expect(readQuery("space type:games ")).toEqual({ kind: "games", text: "space " });
  expect(readQuery("type:nothing")).toEqual({ text: "type:nothing" });
  // The router reads digits in an address as a number.
  expect(readQuery(2048)).toEqual({ text: "2048" });
  expect(readQuery({ type: "games" })).toEqual({ text: "" });
  for (const query of ["type:shared my game", "type:trash", "space"])
    expect(writeQuery(readQuery(query))).toBe(query);
  expect(writeQuery({ text: "" })).toBeUndefined();
});
