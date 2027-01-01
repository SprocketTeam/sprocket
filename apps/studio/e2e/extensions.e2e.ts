import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { openCounter } from "./counter.ts";

const extensions = (page: Page) => page.getByRole("complementary", { name: "Extensions" });

async function openBlockSearch(page: Page, query: string) {
  await page.getByRole("button", { name: /^Explorer/ }).click();
  await page
    .getByRole("treeitem", { name: "Home" })
    .getByRole("button", { name: "Open script" })
    .click();
  await page.getByRole("button", { name: /^Add Block/ }).click();
  await page.getByPlaceholder("Add a block, or type code").fill(query);
  return page.getByRole("dialog", { name: "All blocks" });
}

async function closeBlockSearch(page: Page) {
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "All blocks" })).toBeHidden();
}

test.beforeEach(async ({ page }) => {
  await openCounter(page);
  await page.getByRole("button", { name: /^Extensions/ }).click();
});

test("Pacer's blocks are part of Sprocket, not an extension to add", async ({ page }) => {
  await expect(extensions(page).getByText("TanStack Pacer")).toHaveCount(0);

  const menu = await openBlockSearch(page, "debounce");
  const debounce = menu.getByRole("option", { name: /^debounce/ });
  await expect(debounce).toBeVisible();
  await expect(debounce).not.toContainText("requires");
});

test("importing a file needs outside extensions on, asks for permissions, and its blocks are offered once it is in the project", async ({
  page,
}) => {
  await extensions(page).getByRole("button", { name: "Import extension" }).click();
  await page.getByRole("menuitem", { name: "From File…" }).click();
  const importDialog = page.getByRole("dialog", { name: "Import extension" });
  await expect(importDialog.locator("input[type=file]")).toHaveCount(0);
  await importDialog.getByRole("button", { name: "Open Settings" }).click();
  await expect(importDialog).toBeHidden();
  const allow = page.getByRole("checkbox", { name: /Import extensions from any URL or file/ });
  await allow.click();
  await page
    .getByRole("alertdialog", { name: "Allow outside extensions?" })
    .getByRole("button", { name: "Allow" })
    .click();
  await expect(allow).toBeChecked();

  await extensions(page).getByRole("button", { name: "Import extension" }).click();
  await page.getByRole("menuitem", { name: "From File…" }).click();
  await page.getByRole("tab", { name: "From file" }).click();
  await page
    .locator("input[type=file]")
    .setInputFiles(resolve(import.meta.dirname, "../public/extensions/web-tools.ts"));
  await page
    .getByRole("dialog", { name: "Import extension" })
    .getByRole("button", { name: "Continue" })
    .click();

  const review = page.getByRole("alertdialog", { name: /Install “Web Tools”/ });
  await expect(review.getByText("4 blocks")).toBeVisible();
  const internet = review.getByRole("checkbox", { name: /Access the internet/ });
  await internet.click();
  await expect(internet).not.toBeChecked();
  await review.getByRole("button", { name: "Install" }).click();
  await expect(review).toBeHidden();

  await expect(
    extensions(page)
      .getByRole("listitem")
      .filter({ hasText: "Web Tools" })
      .getByRole("button", { name: "Add", exact: true }),
  ).toHaveCount(0);
  await expect(extensions(page).getByRole("button", { name: /^Web Tools/ })).toBeVisible();

  const menu = await openBlockSearch(page, "reverse");
  const reverse = menu.getByRole("option", { name: /^reverse/ });
  await expect(reverse).toBeVisible();
  await expect(reverse).not.toContainText("requires");
  await closeBlockSearch(page);

  await page.getByRole("button", { name: /^Extensions/ }).click();
  await extensions(page)
    .getByRole("button", { name: /^Web Tools/ })
    .click({ button: "right" });
  await page.getByRole("menuitem", { name: "Uninstall" }).click();
  await page
    .getByRole("alertdialog", { name: "Uninstall Web Tools?" })
    .getByRole("button", { name: "Uninstall" })
    .click();
  await expect(extensions(page).getByRole("button", { name: /^Web Tools/ })).toHaveCount(0);
});
