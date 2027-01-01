import { expect, it } from "vite-plus/test";
import { OWN_DASHBOARD, pagesFor } from "../src/lib/dashboard/places.ts";

const account = {
  notifications: 0,
  member: false,
  organizations: true,
  children: false,
  apps: true,
};

it("only staff have the staff dashboard, last and in no group", () => {
  const last = (staff?: boolean) => pagesFor({ ...account, staff }).at(-1)!;
  expect(last(true)).toMatchObject({
    rows: [{ to: "/dashboard/staff", label: "Staff Dashboard" }],
  });
  expect(last(true).label).toBeUndefined();
  expect(last().label).toBe("You");
  expect(OWN_DASHBOARD.to).toBe("/dashboard");
});
