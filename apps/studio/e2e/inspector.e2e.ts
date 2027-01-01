import { expect, test } from "@playwright/test";
import { openCounter } from "./counter.ts";

test.beforeEach(async ({ page }) => {
  await openCounter(page);
});

test("selecting a node shows its properties, and a text change shows in the Scene", async ({
  page,
}) => {
  const inspector = page.getByRole("region", { name: "Inspector" });
  const preview = page.getByRole("region", { name: "Scene", exact: true });

  await page.getByRole("treeitem", { name: "AddButton" }).click();
  await expect(inspector.getByRole("textbox", { name: "name" })).toHaveValue("AddButton");
  await expect(preview.getByRole("button", { name: "Add one" })).toBeVisible();

  const text = inspector.getByRole("textbox", { name: "text", exact: true });
  await text.fill("Plus one");
  await text.press("Enter");
  await expect(preview.getByRole("button", { name: "Plus one" })).toBeVisible();
  await expect(preview.getByRole("button", { name: "Add one" })).toHaveCount(0);

  await page.getByRole("treeitem", { name: "Count" }).click();
  await expect(inspector.getByRole("textbox", { name: "name" })).toHaveValue("Count");
  await expect(inspector.getByRole("textbox", { name: "text", exact: true })).toHaveValue("0");
});

test("a number typed into a field reaches the Scene, and Clear takes it away", async ({ page }) => {
  const inspector = page.getByRole("region", { name: "Inspector" });
  const heading = page
    .getByRole("region", { name: "Scene", exact: true })
    .getByRole("heading", { name: "0" });

  await page.getByRole("treeitem", { name: "Count" }).click();
  const size = inspector.getByRole("textbox", { name: "fontSize" });
  await expect(size).toHaveValue("");
  await size.fill("48");
  await size.press("Enter");
  await expect(heading).toHaveCSS("font-size", "48px");

  await expect(size).toHaveValue("48");
  await size.locator("xpath=..").getByRole("button", { name: "Clear" }).click();
  await expect(size).toHaveValue("");
  await expect(heading).not.toHaveCSS("font-size", "48px");
});

test("Reset to the default value on a property that has one", async ({ page }) => {
  const inspector = page.getByRole("region", { name: "Inspector" });

  await page.getByRole("treeitem", { name: "Column" }).click();
  const gap = inspector.getByRole("textbox", { name: "gap" });
  await expect(gap).toHaveValue("12");

  await inspector.getByRole("button", { name: "Reset to 8" }).click();
  await expect(gap).toHaveValue("8");
  await expect(inspector.getByRole("button", { name: "Reset to 8" })).toBeDisabled();

  await gap.fill("20");
  await gap.press("Enter");
  await expect(inspector.getByRole("button", { name: "Reset to 8" })).toBeEnabled();
});

test("a choice property: Enter and Escape unfocus, and clearing the text lists every option", async ({
  page,
}) => {
  const inspector = page.getByRole("region", { name: "Inspector" });
  await page.getByRole("treeitem", { name: "Column" }).click();
  const field = inspector.getByRole("textbox", { name: "align", exact: true });
  const before = await field.inputValue();

  await field.click();
  await field.fill("");
  const list = page.getByRole("listbox");
  await expect(list).toBeVisible();
  const all = await list.getByRole("option").count();
  expect(all).toBeGreaterThan(1);

  const box = await field.locator("xpath=..").boundingBox();
  const popup = await list
    .locator("xpath=ancestor::*[@data-slot='combobox-content']")
    .boundingBox();
  expect(Math.abs(popup!.width - box!.width)).toBeLessThan(1.5);
  expect(Math.abs(popup!.x - box!.x)).toBeLessThan(1.5);

  await field.press("Escape");
  await expect(field).not.toBeFocused();
  await expect(list).toHaveCount(0);
  await expect(field).toHaveValue(before);

  await field.click();
  await field.press("ArrowDown");
  await field.press("Enter");
  await expect(field).not.toBeFocused();
  await expect(list).toHaveCount(0);
});
