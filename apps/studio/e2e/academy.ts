import type { Page, Route } from "@playwright/test";
import { answerAcademy, newLearner } from "../tests/mockAcademy.ts";

/** Opens a lesson with `/api/academy` answered here, so it needs no account and no published lessons. */
export async function openLesson(page: Page, id: string) {
  const learner = newLearner();
  await page.route(/\/api\/academy(\/|$)/, async (route: Route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    const body: unknown = request.method() === "POST" ? request.postDataJSON() : undefined;
    const { status, data } = answerAcademy(learner, pathname.slice("/api/academy".length), body);
    await route.fulfill({ status, json: data });
  });
  await page.goto(`/lesson/${id}`);
}
