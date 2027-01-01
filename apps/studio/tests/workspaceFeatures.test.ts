import { expect, test } from "vite-plus/test";
import { WORKSPACE_ICONS, type Extension } from "@sprocket/lang";
import { cloudBlocks } from "../src/cloud/blocks.ts";
import { academy } from "../src/course/academy.ts";
import { networking } from "../src/networking/extension.ts";
import {
  choicesOf,
  editorExtensions,
  toggleExtension,
  WORKSPACE_SETTINGS,
  withChoices,
} from "../src/editor/shell/workspaceFeatures.ts";
import { findWorkspaceIcons, knownIcon } from "../src/editor/shell/workspaceIcons.ts";
import { SETTINGS } from "../src/settings/schema.ts";

const KNOWN = ["inspector", "signals", "mixer"];
const ALL: Extension[] = [academy, cloudBlocks, networking];

test("only editor extensions are a workspace's choice", () => {
  expect(editorExtensions(ALL).map((e) => e.id)).toEqual([academy.id]);
  const both = {
    ...cloudBlocks,
    contributes: { ...cloudBlocks.contributes, commands: [{ id: "a", title: "A" }] },
  };
  expect(editorExtensions([both])).toHaveLength(1);
});

test("saving drops a project extension from the list and keeps one that isn't installed", () => {
  const features = { extensions: [cloudBlocks.id, "someone.tools"] };
  const choices = choicesOf(features, KNOWN, ALL);
  expect(withChoices(features, choices, KNOWN)).toEqual({ extensions: ["someone.tools"] });
});

test("nothing changed is nothing saved, and what the dialog doesn't show stays", () => {
  expect(withChoices({}, choicesOf({}, KNOWN, ALL), KNOWN)).toEqual({});
  const features = {
    views: { html: false },
    menus: ["File"],
    hidePanels: ["other.ext/list", "mixer"],
    settings: { "run.showFps": true },
  };
  const choices = choicesOf(features, KNOWN, ALL);
  expect(choices.hiddenPanels).toEqual(["mixer"]);
  expect(withChoices(features, choices, KNOWN)).toEqual(features);
});

test("a panel can come back in a workspace that lists the only ones it has", () => {
  const features = { panels: ["scene", "inspector"] };
  const choices = choicesOf(features, KNOWN, ALL);
  expect(choices.hiddenPanels).toEqual(["signals", "mixer"]);
  const saved = withChoices(features, { ...choices, hiddenPanels: ["signals"] }, KNOWN);
  expect(saved).toEqual({ panels: ["scene", "inspector", "mixer"], hidePanels: ["signals"] });
});

test("all extensions on is no list", () => {
  expect(toggleExtension(null, ["a.a", "b.b"], "a.a", false)).toEqual(["b.b"]);
  expect(toggleExtension(["b.b"], ["a.a", "b.b"], "a.a", true)).toBeNull();
});

test("the settings it offers are on, off, or a choice", () => {
  for (const id of WORKSPACE_SETTINGS)
    expect(["boolean", "string"]).toContain(typeof SETTINGS[id].default);
});

test("icons are found by name, and an unknown saved one is the default", () => {
  expect(findWorkspaceIcons("")).toHaveLength(WORKSPACE_ICONS.length);
  expect(findWorkspaceIcons("game cont")).toEqual(["gamepad"]);
  expect(findWorkspaceIcons("zzz")).toEqual([]);
  expect(knownIcon("rocket")).toBe("rocket");
  expect(knownIcon("toString")).toBe("layout");
});
