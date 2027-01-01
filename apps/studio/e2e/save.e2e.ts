import { expect, test } from "@playwright/test";
import { openLesson } from "./academy.ts";

test("⌘S says what the project was saved as", async ({ page }) => {
  await openLesson(page, "make-it-respond");
  await page.getByRole("dialog").getByRole("button", { name: "Start" }).click();
  await page.keyboard.press("ControlOrMeta+s");
  await expect(page.getByRole("status").getByText("Saved as Lesson")).toBeVisible();
});
