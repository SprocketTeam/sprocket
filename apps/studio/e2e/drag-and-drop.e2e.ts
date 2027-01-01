import { expect, test, type Locator, type Page } from "@playwright/test";
import { openLesson } from "./academy.ts";

const canvas = (page: Page) => page.getByRole("region", { name: "Blocks workspace." }).first();

// A new block follows the pointer until a click puts it down.
async function place(page: Page, code: string, x: number, y: number, stacks: number) {
  await page.getByRole("button", { name: /^Add Block/ }).click();
  await page.getByPlaceholder("Add a block, or type code").fill(code);
  await page.keyboard.press("Enter");
  const box = (await canvas(page).boundingBox())!;
  await page.mouse.move(box.x + x, box.y + y, { steps: 4 });
  await page.mouse.click(box.x + x, box.y + y);
  await expect(page.locator(".blocklyBlockDragSurface .blocklyDraggable")).toHaveCount(0);
  await expect(stackCount(page, stacks)).toBeAttached();
}

const stackCount = (page: Page, n: number) =>
  canvas(page).getByRole("figure", {
    name: n === 1 ? "1 stack of blocks" : `${n} stacks of blocks`,
  });

async function centerOf(block: Locator) {
  let last = "";
  await expect
    .poll(async () => {
      const now = JSON.stringify(await block.boundingBox());
      const settled = now === last;
      last = now;
      return settled;
    })
    .toBe(true);
  return JSON.parse(last) as { x: number; y: number; width: number; height: number };
}

// Grabs `block` by `grab` (offset from its top-left) and drops it so that offset lands on `to`.
async function drag(
  page: Page,
  block: Locator,
  grab: { x: number; y: number },
  to: () => Promise<{ x: number; y: number }>,
) {
  const box = await centerOf(block);
  await page.mouse.move(box.x + grab.x, box.y + grab.y);
  await page.mouse.down();
  await page.mouse.move(box.x + grab.x + 20, box.y + grab.y + 20, { steps: 4 });
  await expect(page.getByLabel("Delete", { exact: true })).toHaveAttribute("aria-hidden", "false");
  const target = await to();
  await page.mouse.move(target.x, target.y, { steps: 12 });
  await page.mouse.move(target.x + 1, target.y + 1, { steps: 2 });
  return {
    drop: () => page.mouse.up(),
  };
}

test.beforeEach(async ({ page }) => {
  await openLesson(page, "make-it-respond");
  await page.getByRole("dialog").getByRole("button", { name: "Start" }).click();
  await expect(stackCount(page, 0)).toBeAttached();
});

test("dragging a block under a hat snaps it into the hat's stack, and dragging it out unsnaps it", async ({
  page,
}) => {
  await place(page, "when HelloButton pressed", 300, 100, 1);
  await place(page, "set text of Greeting to Hi", 300, 300, 2);
  const hat = page.locator(".sp_when_signal");
  const set = page.locator(".sp_set_prop");
  const hatBox = await centerOf(hat);
  const held = await drag(page, set, { x: 10, y: 15 }, async () => ({
    x: hatBox.x + 10,
    y: hatBox.y + hatBox.height + 15,
  }));
  await held.drop();
  await expect(stackCount(page, 1)).toBeAttached();
  await expect(hat.locator(".sp_set_prop")).toHaveCount(1);

  const stuck = page.locator(".sp_when_signal .sp_set_prop");
  const away = await drag(page, stuck, { x: 10, y: 15 }, async () => ({ x: 560, y: 600 }));
  await away.drop();
  await expect(stackCount(page, 2)).toBeAttached();
  await expect(hat.locator(".sp_set_prop")).toHaveCount(0);
});

test("dragging a reporter onto a slot plugs it in", async ({ page }) => {
  await place(page, "set text of Greeting to Hi", 300, 100, 1);
  await place(page, "join", 300, 300, 2);
  const join = page.locator(".sp_binary");
  const slot = page.locator(".sp_set_prop > .sp_text, .sp_set_prop .blocklyShadow").first();
  const joinBox = await centerOf(join);
  const slotBox = await centerOf(slot);
  const held = await drag(
    page,
    join,
    { x: joinBox.width / 2, y: joinBox.height / 2 },
    async () => ({
      x: slotBox.x + joinBox.width / 2,
      y: slotBox.y + slotBox.height / 2,
    }),
  );
  await held.drop();
  await expect(stackCount(page, 1)).toBeAttached();
  await expect(page.locator(".sp_set_prop .sp_binary")).toHaveCount(1);
});

test("dropping a block on the Delete zone removes it", async ({ page }) => {
  await place(page, "set text of Greeting to Hi", 300, 100, 1);
  const set = page.locator(".sp_set_prop");
  const zone = page.getByLabel("Delete", { exact: true });
  const held = await drag(page, set, { x: 10, y: 15 }, async () => {
    const box = (await zone.boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  });
  await expect(zone).toHaveAttribute("data-hot", "true");
  await held.drop();
  await expect(page.locator(".sp_set_prop")).toHaveCount(0);
  await expect(stackCount(page, 0)).toBeAttached();
});
