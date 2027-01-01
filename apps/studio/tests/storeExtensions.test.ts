import { beforeEach, expect, test } from "vite-plus/test";
import { isFromStore, isInstalled, setInstalled } from "../src/extensions/store.ts";
import { NETWORKING } from "../src/networking/ids.ts";

beforeEach(() => setInstalled(NETWORKING, false));

test("Networking is there to install, and isn't installed until someone does", () => {
  expect(isFromStore(NETWORKING)).toBe(true);
  expect(isInstalled(NETWORKING)).toBe(false);
  setInstalled(NETWORKING, true);
  expect(isInstalled(NETWORKING)).toBe(true);
  expect(localStorage.getItem("sprocket:store-extensions")).toContain(NETWORKING);
});

test("what's part of Sprocket or came from a file always counts as installed", () => {
  for (const id of ["sprocket.cloud", "me.dice"]) {
    setInstalled(id, false);
    expect(isInstalled(id)).toBe(true);
  }
});
