import { expect, test, type Locator, type Page } from "@playwright/test";
import { openCounter } from "./counter.ts";

// In steps: Playwright's one-step dragTo only starts a native drag once per page.
async function drag(page: Page, from: Locator, to: Locator) {
  await from.scrollIntoViewIfNeeded();
  const a = (await from.boundingBox())!;
  const b = (await to.boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 10, a.y + a.height / 2 + 10, { steps: 5 });
  await page.mouse.move(b.x + Math.min(30, b.width / 2), b.y + b.height / 2, { steps: 10 });
  await page.mouse.up();
}

test("Assets: grid by default, folders, and dragging in and out", async ({ page }) => {
  await openCounter(page);
  await page.getByRole("menuitem", { name: "View" }).click();
  await page.getByRole("menuitem", { name: "Assets" }).click();
  const assets = page.getByTestId("bottom");

  const scenes = assets.getByRole("group", { name: "Scenes" });
  await expect(scenes).toHaveClass(/grid/);
  // The list is shorter, so everything fits in the bottom bar.
  await assets.getByRole("button", { name: "Show as list" }).click();
  await expect(scenes).not.toHaveClass(/grid/);
  const scene = scenes.getByRole("option").first();
  const sceneName = (await scene.textContent())!.replace("Main", "").trim();

  await assets.getByRole("button", { name: "New Folder" }).click();
  const name = assets.getByRole("textbox", { name: "Name", exact: true });
  await expect(name).toBeFocused();
  await name.fill("Screens");
  await name.press("Enter");
  const folder = assets.getByRole("button", { name: /^Screens/ });
  const inside = assets.getByRole("group", { name: "Screens" });

  await drag(page, scene, folder);
  await expect(inside.getByRole("group", { name: "Screens" })).toContainText(sceneName);
  await expect(scenes).toHaveCount(0);

  // A second folder dragged into the first nests there.
  await assets.getByRole("button", { name: "New Folder" }).click();
  await page.keyboard.press("Enter");
  await drag(page, assets.getByRole("button", { name: "New Folder 0" }), folder);
  await expect(inside.getByRole("group", { name: "New Folder" })).toBeVisible();

  // Dropping outside any folder (a group header is part of the top level) moves it out.
  const row = inside.getByRole("option").filter({ hasText: sceneName });
  await drag(page, row, assets.getByRole("button", { name: /^Scenes/ }));
  await expect(scenes).toContainText(sceneName);

  // Deleting a folder keeps what was in it.
  await folder.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Delete Folder" }).click();
  await expect(folder).toHaveCount(0);
  await expect(assets.getByRole("button", { name: "New Folder 0" })).toBeVisible();
});

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==",
  "base64",
);

test("an image dropped on the 2D stage becomes a Sprite there", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /^Empty Game/ }).click();
  await page.getByRole("menuitem", { name: "View" }).click();
  await page.getByRole("menuitem", { name: "Assets" }).click();
  const assets = page.getByTestId("bottom");

  const chooser = page.waitForEvent("filechooser");
  await assets.getByRole("button", { name: "Upload images" }).click();
  await (await chooser).setFiles({ name: "dot.png", mimeType: "image/png", buffer: PNG });
  const image = assets.getByRole("group", { name: "Images" }).getByRole("option");
  await expect(image).toContainText("dot.png");

  await drag(
    page,
    image,
    page.getByRole("region", { name: "Scene", exact: true }).locator("[data-stage]"),
  );
  await expect(page.getByRole("treeitem", { name: /^Sprite/ })).toBeVisible();
  await expect(page.getByTestId("right")).toContainText("dot.png");
});
