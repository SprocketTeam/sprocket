import { isRedirect, type ParsedLocation } from "@tanstack/react-router";
import { expect, it } from "vite-plus/test";
import { movedTo, toConfirm, toDashboard } from "../src/lib/moved.ts";

function moved(publicHref: string) {
  try {
    return toDashboard({ location: { publicHref } as ParsedLocation });
  } catch (error) {
    if (!isRedirect(error)) throw error;
    return [error.status, error.options.href];
  }
}

it("sends the old addresses to the dashboard with their search", () => {
  expect(moved("/home")).toEqual([308, "/dashboard"]);
  expect(moved("/home?a=b#top")).toEqual([308, "/dashboard?a=b#top"]);
  expect(moved("/apps?project=1&name=My+Game")).toEqual([
    308,
    "/dashboard/apps?project=1&name=My+Game",
  ]);
  expect(moved("/organizations/home")).toEqual([308, "/dashboard/organizations/home"]);
});

it("sends staff's old addresses to the dashboard", () => {
  expect(moved("/staff/news/new")).toEqual([308, "/dashboard/staff/news/new"]);
  try {
    movedTo("/dashboard/staff/reports")({ location: { searchStr: "?a=b" } as ParsedLocation });
  } catch (error) {
    if (!isRedirect(error)) throw error;
    expect(error.options.href).toBe("/dashboard/staff/reports?a=b");
  }
  expect.assertions(2);
});

it("sends the old address for confirming to the new one, and leaves plain sign-in alone", () => {
  const go = (searchStr: string) => {
    try {
      toConfirm({ location: { searchStr } as ParsedLocation });
    } catch (error) {
      if (!isRedirect(error)) throw error;
      return error.options.href;
    }
  };
  expect(go("?verify=&next=%2Fdashboard%2Faccount%23security")).toBe(
    "/confirm?next=%2Fdashboard%2Faccount%23security",
  );
  expect(go("?verify")).toBe("/confirm");
  expect(go("?next=%2Fdashboard")).toBeUndefined();
});
