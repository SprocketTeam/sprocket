import { orgFeatures, PLANS } from "@sprocket/course";
import { expect, it } from "vite-plus/test";

it("gives lesson solutions only to the people who teach in an organization", () => {
  const plan = PLANS.organization;
  for (const role of ["owner", "admin", "instructor", "member,instructor"])
    expect(orgFeatures(plan, role), role).toEqual(plan.features);
  expect(orgFeatures(plan, "member")).toEqual(plan.features.filter((f) => f !== "org.solutions"));
});
