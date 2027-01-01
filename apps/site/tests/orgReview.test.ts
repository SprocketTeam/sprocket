import { expect, it } from "vite-plus/test";
import { readDecision } from "../src/lib/server/orgReview.ts";

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
};

it("approves an organization only once its consent is confirmed", () => {
  expect(readDecision(form({ id: "o1", action: "approve" }))).toHaveProperty("error");
  expect(readDecision(form({ id: "o1", action: "approve", consent: "yes" }))).toEqual({
    id: "o1",
    status: "approved",
  });
  expect(readDecision(form({ id: "o1", action: "suspend" }))).toEqual({
    id: "o1",
    status: "suspended",
  });
  expect(readDecision(form({ action: "approve", consent: "yes" }))).toHaveProperty("error");
  expect(readDecision(form({ id: "o1", action: "delete" }))).toHaveProperty("error");
});
