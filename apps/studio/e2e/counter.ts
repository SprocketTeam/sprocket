import type { Page } from "@playwright/test";
import { counter } from "../tests/smallProjects.ts";

/** Opens a small project: a number (`Count`) and an "Add one" button (`AddButton`) in a `Column`. */
export async function openCounter(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: /^New Project/ }).waitFor();
  await page.evaluate(async (project) => {
    const path = "/src/editor/projects/actions.ts";
    const { newProject } = await import(/* @vite-ignore */ path);
    newProject("empty", project, "Counter");
  }, counter() as object);
}
