import { expect, test, type Page } from "@playwright/test";
import { openCounter } from "./counter.ts";

const side = (page: Page) => page.getByRole("complementary", { name: "Source Control" });

async function commit(page: Page, message: string) {
  await page.getByRole("textbox", { name: "Commit message" }).fill(message);
  await page.getByRole("button", { name: /^Commit( Staged)?$/ }).click();
  await expect(page.getByRole("textbox", { name: "Commit message" })).toHaveValue("");
}

async function setButtonText(page: Page, text: string) {
  await page.getByRole("button", { name: "Explorer" }).click();
  await page.getByRole("treeitem", { name: "AddButton" }).click();
  const field = page
    .getByRole("region", { name: "Inspector" })
    .getByRole("textbox", { name: "text", exact: true });
  await field.fill(text);
  await field.press("Enter");
  await page.getByRole("button", { name: "Source Control" }).click();
}

test.beforeEach(async ({ page }) => {
  await openCounter(page);
  await page.getByRole("button", { name: "Source Control" }).click();
});

test("a new project's files are changes, and committing them puts the commit in history", async ({
  page,
}) => {
  await expect(side(page).getByRole("button", { name: "Changes (5)" })).toBeVisible();
  await expect(side(page).getByText("No commits yet")).toBeVisible();
  await expect(page.getByRole("button", { name: "Commit", exact: true })).toHaveAttribute(
    "aria-disabled",
    "true",
  );

  await commit(page, "First save");
  await expect(side(page).getByText("No changes")).toBeVisible();
  await expect(side(page).getByRole("button", { name: /^First save main/ })).toBeVisible();
});

test("stage a changed file, commit it, and open the commit to see the file", async ({ page }) => {
  await commit(page, "Start");
  await setButtonText(page, "Plus one");
  await expect(side(page).getByText("AddButton", { exact: true })).toBeVisible();

  const row = side(page).getByRole("listitem").filter({ hasText: "AddButton" });
  await row.hover();
  await row.getByRole("button", { name: "Stage" }).click();
  await expect(side(page).getByText("Staged", { exact: true })).toBeVisible();

  await page.getByRole("textbox", { name: "Commit message" }).fill("Rename the button");
  await page.getByRole("button", { name: "Commit Staged" }).click();
  await expect(side(page).getByRole("button", { name: /^Rename the button main/ })).toBeVisible();
  await expect(side(page).getByRole("button", { name: /^Start/ })).toBeVisible();
  await expect(side(page).getByText("AddButton", { exact: true })).toHaveCount(0);

  await side(page)
    .getByRole("button", { name: /^Rename the button/ })
    .click();
  await expect(side(page).getByText("AddButton", { exact: true })).toBeVisible();
});

test("create a branch, commit on it, and switching branches switches the project", async ({
  page,
}) => {
  const preview = page.getByRole("region", { name: "Scene", exact: true });
  await commit(page, "Start");

  await side(page).getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Create Branch…" }).click();
  await page.keyboard.type("rename");
  await page.getByRole("option", { name: "rename" }).click();
  await expect(side(page).getByRole("button", { name: "rename", exact: true })).toBeVisible();

  await setButtonText(page, "Plus one");
  await commit(page, "Rename the button");
  await expect(preview.getByRole("button", { name: "Plus one" })).toBeVisible();

  await side(page).getByRole("button", { name: "rename", exact: true }).click();
  await page.getByRole("option", { name: "main" }).click();
  await expect(side(page).getByRole("button", { name: "main", exact: true })).toBeVisible();
  await expect(preview.getByRole("button", { name: "Add one" })).toBeVisible();
  await expect(side(page).getByRole("button", { name: /^Rename the button/ })).toHaveCount(0);

  await side(page).getByRole("button", { name: "main", exact: true }).click();
  await page.getByRole("option", { name: "rename" }).click();
  await expect(preview.getByRole("button", { name: "Plus one" })).toBeVisible();
  await expect(side(page).getByRole("button", { name: /^Rename the button/ })).toBeVisible();
});
