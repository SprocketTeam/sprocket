import { expect, test } from "@playwright/test";
import { openLesson } from "./academy.ts";

test("a lesson opens with its steps, and Start puts them in the Lesson panel", async ({ page }) => {
  await openLesson(page, "make-it-respond");
  const intro = page.getByRole("dialog");
  await expect(intro.getByRole("heading", { name: "Make it respond" })).toBeVisible();
  await intro.getByRole("button", { name: "Start" }).click();
  await expect(intro).toBeHidden();
  await expect(page.getByRole("region", { name: "Lesson" })).toContainText("Listen for the signal");
});

test("Check my work on the starter shows the Checks tab with what failed", async ({ page }) => {
  await openLesson(page, "make-it-respond");
  await page.getByRole("dialog").getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Check my work" }).click();
  await expect(page.getByRole("tab", { name: "Checks", selected: true })).toBeVisible();
  await expect(
    page.getByText("Pressing HelloButton didn't change what Greeting shows."),
  ).toBeVisible();
});

test("typing code adds blocks, Run plays them, and the checks pass", async ({ page }) => {
  await openLesson(page, "make-it-respond");
  await page.getByRole("dialog").getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: /^Add Block/ }).click();
  await page
    .getByPlaceholder("Add a block, or type code")
    .fill("when HelloButton pressed set text of Greeting to Hello!");
  await page.keyboard.press("Enter");
  // A new block follows the pointer until a click puts it down.
  await page
    .getByRole("region", { name: "Blocks workspace." })
    .first()
    .click({ position: { x: 150, y: 250 } });
  await page.getByRole("button", { name: "Run", exact: true }).click();
  const preview = page.getByRole("region", { name: "Game" });
  await preview.getByRole("button", { name: "Say hello" }).click();
  await expect(preview.getByText("Hello!")).toBeVisible();
  await page.getByRole("button", { name: "Check my work" }).click();
  await expect(page.getByText("3 of 3 checks passed")).toBeAttached();
});
