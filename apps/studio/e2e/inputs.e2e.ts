import { expect, test } from "@playwright/test";
import { openLesson } from "./academy.ts";

test("a function's input is a chip: + adds one, clicking it edits it, dragging it gives its name", async ({
  page,
}) => {
  await openLesson(page, "make-it-respond");
  await page.getByRole("dialog").getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: /^Add Block/ }).click();
  await page.getByPlaceholder("Add a block, or type code").fill("Create function");
  await page.keyboard.press("Enter");

  const canvas = page.getByRole("region", { name: "Blocks workspace." }).first();
  await canvas.getByRole("button", { name: "Add an input" }).click();
  const chip = page.locator(".sp-param-chip");
  await expect(chip).toHaveText("input1: number");

  await chip.click();
  const name = page.getByLabel("Name");
  await name.fill("points");
  await name.press("Enter");
  await expect(chip).toHaveText("points: number");

  await page.getByRole("switch", { name: "Default Value" }).click();
  await expect(chip).toHaveText("points: number = 0");

  await page.keyboard.press("Escape");
  const box = (await chip.boundingBox())!;
  await page.mouse.move(box.x + 10, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 40, box.y + 80, { steps: 5 });
  await page.mouse.up();
  await expect(page.locator(".sp_var")).toHaveCount(1);

  await page.locator(".blocklyText", { hasText: "define" }).first().click();
  for (let i = 0; i < 8 && !(await page.locator(".sp-param-chip.blocklyActiveFocus").count()); i++)
    await page.keyboard.press("ArrowRight");
  await expect(page.locator(".sp-param-chip.blocklyActiveFocus")).toHaveCount(1);
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Remove" }).click();
  await expect(chip).toHaveCount(0);
});
