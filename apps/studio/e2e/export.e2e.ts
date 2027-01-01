import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { expect, test } from "@playwright/test";
import { openCounter } from "./counter.ts";

test("Export downloads a page that runs the project on its own", async ({
  page,
  context,
}, testInfo) => {
  // The first export builds the player.
  test.setTimeout(180_000);
  await page.addInitScript(() => {
    delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker;
  });
  await openCounter(page);

  await page.getByRole("menuitem", { name: "File" }).click();
  const download = page.waitForEvent("download", { timeout: 150_000 });
  await page.getByRole("menuitem", { name: "Export…", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Export", exact: true }).click();
  const file = testInfo.outputPath("export.html");
  await (await download).saveAs(file);

  const exported = await context.newPage();
  const errors: string[] = [];
  exported.on("pageerror", (error) => errors.push(error.message));
  await exported.goto(pathToFileURL(file).href);
  await expect(exported.getByRole("heading", { name: "0" })).toBeVisible();
  await exported.getByRole("button", { name: "Add one" }).click();
  await expect(exported.getByRole("heading", { name: "1" })).toBeVisible();
  expect(errors).toEqual([]);

  // about:blank blocks storage, like a sandboxed iframe.
  const blocked = await context.newPage();
  blocked.on("pageerror", (error) => errors.push(error.message));
  await blocked.setContent(await readFile(file, "utf8"));
  await blocked.getByRole("button", { name: "Add one" }).click();
  await expect(blocked.getByRole("heading", { name: "1" })).toBeVisible();
  expect(errors).toEqual([]);
});
