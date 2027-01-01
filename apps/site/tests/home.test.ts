import { expect, it } from "vite-plus/test";
import { defaultSections, readHome, SECTIONS } from "../src/lib/dashboard/home.ts";

const shown = (hasProjects: boolean) =>
  defaultSections(hasProjects).flatMap(({ id, shown }) => (shown ? [id] : []));

it("starts someone new with Academy, and someone with projects with their projects", () => {
  expect(shown(false)[0]).toBe("academy");
  expect(shown(false)).not.toContain("projects");
  expect(shown(true)[0]).toBe("projects");
  // A hidden one is there too, so it can be turned on in its place.
  expect(defaultSections(false)[0]).toEqual({ id: "projects", shown: false });
});

it("keeps the place of a hidden section", () => {
  const sections = [
    { id: "news", shown: true },
    { id: "projects", shown: false },
    { id: "academy", shown: true },
    { id: "explore", shown: false },
    { id: "templates", shown: true },
  ];
  expect(readHome({ sections }).sections).toEqual(sections);
});

it("leaves out what it doesn't know, and reads the shown ones that were saved before", () => {
  expect(readHome(null)).toEqual({ start: "home", sections: null });
  const old = readHome({
    start: "https://x.test",
    sections: ["news", "x", "academy", "news", null],
  });
  expect(old.start).toBe("home");
  expect(old.sections!.slice(0, 2)).toEqual([
    { id: "news", shown: true },
    { id: "academy", shown: true },
  ]);
  expect(old.sections!.slice(2).every(({ shown }) => !shown)).toBe(true);
  expect(old.sections!.map(({ id }) => id).toSorted()).toEqual([...SECTIONS].toSorted());
  expect(readHome({ start: "studio", sections: [] }).start).toBe("studio");
});
